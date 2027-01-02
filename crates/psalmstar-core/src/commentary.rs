//! Kommentatoren: ser på hendelsene skjermen får, og sier fra når noe er verdt en replikk.
//! Ren logikk. Selve replikkene ligger i `content/commentary.nb.json`, og velges av skjermen.

use std::collections::HashMap;

use psalmstar_protocol::{GameMode, HostEvent, Lane, LineRating, NoteKind, SongView};

/// Minste tid (ms) mellom to replikker, så de ikke tar oppmerksomheten fra sangen.
pub const GAP_MS: f64 = 9_000.0;
/// Minste tid (ms) før samme hendelse kommenteres igjen.
pub const REPEAT_MS: f64 = 25_000.0;
/// Har det vært stille så lenge (ms), kommer et bibelvers uansett.
pub const VERSE_MS: f64 = 14_000.0;
/// Hendelsen som ber skjermen vise et bibelvers.
pub const VERSE: &str = "verse";
/// Så mye (poeng) må den nye lederen ligge foran.
pub const LEAD_MARGIN: u32 = 150;
/// Replikker om bom og ledelse trenger så mange sangere. Ellers skjønner alle hvem det gjelder.
pub const ANONYMOUS_SINGERS: usize = 3;
/// Andelen av en gyllen note som må treffes.
const GOLDEN_RATIO: f64 = 0.8;
const GOLDEN_MIN_FRAMES: u32 = 5;

#[derive(Default)]
struct Singer {
    /// Gylne noter (start, slutt), og hvor langt vi er kommet.
    golden: Vec<(f64, f64)>,
    next_golden: usize,
    frames: u32,
    hits: u32,
    combo: u32,
    score: u32,
    poor_lines: u32,
    last_line: Option<u32>,
}

impl Singer {
    /// Teller treff i den gylne noten som synges nå. Sann når en note nettopp ble truffet.
    fn golden_hit(&mut self, t: f64, hit: bool) -> bool {
        let mut got = false;
        while let Some(&(start, end)) = self.golden.get(self.next_golden) {
            if t < start {
                break;
            }
            if t <= end {
                self.frames += 1;
                self.hits += u32::from(hit);
                break;
            }
            got |= self.frames >= GOLDEN_MIN_FRAMES
                && f64::from(self.hits) >= GOLDEN_RATIO * f64::from(self.frames);
            self.next_golden += 1;
            (self.frames, self.hits) = (0, 0);
        }
        got
    }
}

pub struct Commentator {
    mode: GameMode,
    singers: HashMap<String, Singer>,
    leader: Option<String>,
    /// Har noen sunget siden forrige linje?
    heard: bool,
    quiet_lines: u32,
    line: Option<u32>,
    last_ms: f64,
    /// Forrige replikk var tøys, så nå er det bibelverset sin tur.
    verse_next: bool,
    last_of: HashMap<&'static str, f64>,
}

impl Commentator {
    pub fn new(song: &SongView, lanes: &[Lane], mode: GameMode) -> Self {
        let singers = lanes
            .iter()
            .map(|l| {
                let golden = song
                    .tracks
                    .get(l.track_index as usize)
                    .into_iter()
                    .flatten()
                    .flat_map(|line| &line.notes)
                    .filter(|n| n.kind == NoteKind::Golden)
                    .map(|n| (n.start_ms, n.end_ms))
                    .collect();
                let singer = Singer {
                    golden,
                    ..Default::default()
                };
                (l.player.id.clone(), singer)
            })
            .collect();
        Self {
            mode,
            singers,
            leader: None,
            heard: false,
            quiet_lines: 0,
            line: None,
            last_ms: f64::NEG_INFINITY,
            verse_next: false,
            last_of: HashMap::new(),
        }
    }

    /// Ser på nye hendelser ved sangtid `song_ms`. Gir høyst én replikk, den viktigste først.
    pub fn react(&mut self, events: &[HostEvent], song_ms: f64) -> Option<HostEvent> {
        let (mut golden, mut perfect, mut misses, mut silence) = (false, false, false, false);
        let (mut combo10, mut combo20, mut rated) = (false, false, false);
        for e in events {
            match e {
                HostEvent::Pitch {
                    player_id,
                    song_ms,
                    midi,
                    hit,
                } => {
                    self.heard |= midi.is_some();
                    if let Some(s) = self.singers.get_mut(player_id) {
                        golden |= s.golden_hit(*song_ms, *hit);
                    }
                }
                HostEvent::Score {
                    player_id,
                    score,
                    combo,
                } => {
                    if let Some(s) = self.singers.get_mut(player_id) {
                        combo10 |= s.combo < 10 && *combo >= 10;
                        combo20 |= s.combo < 20 && *combo >= 20;
                        (s.score, s.combo) = (*score, *combo);
                    }
                }
                HostEvent::LineRated {
                    player_id,
                    line_index,
                    rating,
                } => {
                    rated = true;
                    // Flere sangere får samme linje: stillheten telles én gang per linje.
                    if self.line.is_none_or(|l| *line_index > l) {
                        self.line = Some(*line_index);
                        self.quiet_lines = if self.heard { 0 } else { self.quiet_lines + 1 };
                        self.heard = false;
                        silence |= self.quiet_lines >= 2;
                    }
                    if let Some(s) = self.singers.get_mut(player_id) {
                        s.last_line = Some(*line_index);
                        perfect |= *rating == LineRating::Perfect;
                        s.poor_lines = if *rating == LineRating::Poor {
                            s.poor_lines + 1
                        } else {
                            0
                        };
                        misses |= s.poor_lines >= 3;
                    }
                }
                _ => {}
            }
        }
        let anonymous = self.singers.len() >= ANONYMOUS_SINGERS;
        let lead = rated && anonymous && self.lead_changed();
        let wanted = [
            (silence, "silence"),
            (lead, "leadChange"),
            (combo20, "combo20"),
            (golden, "goldenHit"),
            (combo10, "combo10"),
            // Den som er helt stille, bommer ikke.
            (misses && anonymous && self.quiet_lines == 0, "threeMisses"),
            (perfect, "perfectLine"),
        ];
        if song_ms < self.last_ms + GAP_MS {
            return None;
        }
        // Tøys og bibelvers går på skift. Bare stillhet og bytte av ledelse går foran verset.
        let due = rated && (self.verse_next || song_ms >= self.last_ms.max(0.0) + VERSE_MS);
        let urgent = if self.verse_next { 2 } else { wanted.len() };
        let joke = wanted.into_iter().take(urgent).find_map(|(on, name)| {
            let ready = self
                .last_of
                .get(name)
                .is_none_or(|t| song_ms >= t + REPEAT_MS);
            (on && ready).then_some(name)
        });
        let event = joke.or(due.then_some(VERSE))?;
        self.verse_next = event != VERSE;
        self.last_ms = song_ms;
        self.last_of.insert(event, song_ms);
        Some(HostEvent::Commentary {
            event: event.to_string(),
        })
    }

    /// I duell: har en annen tatt ledelsen? Måles når alle er ferdige med samme linje.
    fn lead_changed(&mut self) -> bool {
        if self.mode != GameMode::Duel {
            return false;
        }
        let mut lines = self.singers.values().map(|s| s.last_line);
        let first = lines.next().flatten();
        if first.is_none() || lines.any(|l| l != first) {
            return false;
        }
        let mut by_score: Vec<_> = self.singers.iter().map(|(id, s)| (s.score, id)).collect();
        by_score.sort_by(|a, b| b.cmp(a));
        if by_score[0].0 < by_score[1].0 + LEAD_MARGIN {
            return false;
        }
        let top = by_score[0].1.clone();
        let changed = self.leader.as_ref().is_some_and(|l| *l != top);
        self.leader = Some(top);
        changed
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use psalmstar_protocol::{LineView, NoteView, Player, MicSource};

    fn lane(id: &str) -> Lane {
        Lane {
            player: Player {
                id: id.into(),
                name: id.into(),
                color: String::new(),
                avatar: String::new(),
                source: MicSource::Phone,
                latency_ms: 0.0,
                connected: true,
            },
            track_index: 0,
        }
    }

    fn talker(ids: &[&str]) -> Commentator {
        let song = SongView {
            id: String::new(),
            title: String::new(),
            artist: String::new(),
            duration_ms: 60_000.0,
            theme: String::new(),
            tracks: vec![vec![LineView {
                start_ms: 0.0,
                end_ms: 1000.0,
                notes: vec![NoteView {
                    start_ms: 100.0,
                    end_ms: 400.0,
                    midi: 60,
                    kind: NoteKind::Golden,
                    text: String::new(),
                }],
            }]],
        };
        let lanes: Vec<Lane> = ids.iter().map(|i| lane(i)).collect();
        Commentator::new(&song, &lanes, GameMode::Duel)
    }

    fn pitch(id: &str, t: f64, midi: Option<f32>, hit: bool) -> HostEvent {
        HostEvent::Pitch {
            player_id: id.into(),
            song_ms: t,
            midi,
            hit,
        }
    }
    fn score(id: &str, score: u32, combo: u32) -> HostEvent {
        HostEvent::Score {
            player_id: id.into(),
            score,
            combo,
        }
    }
    fn line(id: &str, line_index: u32, rating: LineRating) -> HostEvent {
        HostEvent::LineRated {
            player_id: id.into(),
            line_index,
            rating,
        }
    }
    fn said(e: Option<HostEvent>) -> Option<String> {
        e.map(|e| match e {
            HostEvent::Commentary { event } => event,
            other => panic!("{other:?}"),
        })
    }

    #[test]
    fn golden_note_must_be_held() {
        for (hits, want) in [(15, Some("goldenHit")), (8, None)] {
            let mut c = talker(&["a"]);
            let mut ev: Vec<_> = (0..15)
                .map(|i| pitch("a", 100.0 + f64::from(i) * 20.0, Some(60.0), i < hits))
                .collect();
            ev.push(pitch("a", 420.0, None, false));
            assert_eq!(said(c.react(&ev, 420.0)).as_deref(), want);
        }
    }

    #[test]
    fn silence_is_not_called_a_miss() {
        let mut c = talker(&["a"]);
        assert_eq!(c.react(&[line("a", 0, LineRating::Poor)], 1e3), None);
        let e = c.react(&[line("a", 1, LineRating::Poor)], 2e3);
        assert_eq!(said(e).as_deref(), Some("silence"));

        let mut c = talker(&["a", "b", "c"]);
        for i in 0..2 {
            let ev = [
                pitch("a", 5e3, Some(50.0), false),
                line("a", i, LineRating::Poor),
            ];
            assert_eq!(c.react(&ev, 6e3), None);
        }
        let ev = [
            pitch("a", 5e3, Some(50.0), false),
            line("a", 2, LineRating::Poor),
        ];
        assert_eq!(said(c.react(&ev, 7e3)).as_deref(), Some("threeMisses"));
    }

    #[test]
    fn lead_changes_when_both_have_sung_the_line() {
        let mut c = talker(&["a", "b", "c"]);
        let sung = |i, a, b| {
            [
                pitch("a", 0.0, Some(60.0), false),
                line("a", i, LineRating::Ok),
                score("a", a, 0),
                line("b", i, LineRating::Ok),
                score("b", b, 0),
                line("c", i, LineRating::Ok),
                score("c", 0, 0),
            ]
        };
        assert_eq!(c.react(&sung(0, 500, 100), 1e3), None);
        // Bare den ene er ferdig med linja: ingen dom ennå.
        let half = [line("b", 1, LineRating::Ok), score("b", 900, 0)]; // «a» og «c» mangler
        assert_eq!(c.react(&half, 2e3), None);
        let e = c.react(&sung(2, 600, 1000), 3e3);
        assert_eq!(said(e).as_deref(), Some("leadChange"));
    }

    /// Med én eller to sangere skjønner alle hvem replikken gjelder.
    #[test]
    fn never_points_at_one_of_one_or_two_singers() {
        for ids in [&["a"][..], &["a", "b"]] {
            let mut c = talker(ids);
            for i in 0..6 {
                let t = f64::from(i) * 30e3;
                // Siste sanger er stille god, den første bommer på alt. Ledelsen skifter underveis.
                let mut ev = vec![pitch("a", t, Some(50.0), false)];
                for (k, id) in ids.iter().enumerate() {
                    let lead = (i as usize / 2 + k) % 2;
                    ev.push(line(id, i, LineRating::Poor));
                    ev.push(score(id, 500 + lead as u32 * 1000, 0));
                }
                let got = said(c.react(&ev, t));
                assert!(
                    !matches!(got.as_deref(), Some("threeMisses" | "leadChange")),
                    "{} sangere: {got:?}",
                    ids.len()
                );
            }
        }
    }

    #[test]
    fn jokes_and_verses_take_turns() {
        let mut c = talker(&["a"]);
        let mut at = |t: f64, i| {
            let ev = [pitch("a", t, Some(60.0), true), line("a", i, LineRating::Perfect)];
            said(c.react(&ev, t))
        };
        assert_eq!(at(1e3, 0).as_deref(), Some("perfectLine"));
        assert_eq!(at(5e3, 1), None);
        assert_eq!(at(11e3, 2).as_deref(), Some("verse"));
        // Verset er lest, men «perfekt» ble nettopp sagt. Da kommer et nytt vers når det har vært stille lenge.
        assert_eq!(at(21e3, 3), None);
        assert_eq!(at(25.5e3, 4).as_deref(), Some("verse"));
        assert_eq!(at(35e3, 5).as_deref(), Some("perfectLine"));
    }

    #[test]
    fn keeps_quiet_between_remarks() {
        let mut c = talker(&["a"]);
        let combo = |n| [score("a", 0, n)];
        assert!(c.react(&combo(10), 1e3).is_some());
        assert_eq!(c.react(&combo(20), 5e3), None);
        c.react(&combo(0), 6e3);
        // Samme hendelse må vente lenger enn en ny.
        assert_eq!(c.react(&combo(10), 1e3 + GAP_MS), None);
        // Så er det bibelverset sin tur, og etter det kan hendelsen kommenteres igjen.
        let verse = [score("a", 0, 0), line("a", 0, LineRating::Ok)];
        assert_eq!(said(c.react(&verse, 1.8e4)).as_deref(), Some(VERSE));
        assert!(c.react(&combo(10), 1.8e4 + GAP_MS).is_some());
    }
}
