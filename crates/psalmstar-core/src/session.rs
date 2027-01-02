//! `ScoringSession`: én per runde. Tar [`PitchFrame`] inn og gir [`HostEvent`] ut.
//! Ren logikk: ingen I/O, ingen tråder, ingen klokke. Tiden kommer fra `PitchFrame.t`.
//!
//! Bygger på Encore (`PitchPipeline` for aktiv note og stemmeport, `ScoreCalculator` for
//! tidskreditt, bro over korte hull og linjerangering). PsalmStar legger oppå:
//! tolerance i brøkdels halvtoner, 9 000 notepoeng (gylne dobbelt) + 1 000 linjebonus,
//! combo over 80 %, og allsang. Se `SCORING.md`.

use std::collections::{BTreeMap, HashSet};

use encore_core::pitch::note_name_static;
use encore_core::{
    midi_to_frequency, NoteType, PipelineConfig, PitchPipeline, PitchResult, ProcessedPitchFrame,
    ScoreCalculator, Song,
};
use psalmstar_protocol::{
    Difficulty, GameMode, HostEvent, Lane, LineRating, PartyKind, PartyPlan, PitchFrame,
    PlayerResult, RelayLeg,
};

use crate::difficulty::{octave_free_distance, tolerance_semitones};
use crate::latency::LatencyTracker;
use crate::modes::{plan_party, plan_pass_mic, LineSpan, ModeError, PassMicConfig};
use crate::song_view::ULTRASTAR_TO_MIDI;
use crate::titles::Titles;

/// Poeng fordelt på noter, etter lengde (gylne noter teller dobbelt i vektingen).
pub const NOTE_POINTS: f64 = 9000.0;
/// Poeng fordelt på linjer. Hver linje gir full andel ved treff over [`LINE_FULL_BONUS_RATIO`].
pub const LINE_BONUS_POINTS: f64 = 1000.0;
pub const LINE_FULL_BONUS_RATIO: f64 = 0.9;
/// Vekt for gylne noter i notepoengene.
pub const GOLDEN_WEIGHT: f64 = 2.0;
/// En note over denne andelen treff øker combo; ellers nullstilles den.
pub const COMBO_RATIO: f64 = 0.8;
/// Allsang: rammer fra ulike mikrofoner slås sammen i bøtter av denne størrelsen (ms).
pub const SING_ALONG_SLOT_MS: f64 = 20.0;
/// Allsang: en mikrofon som ikke har levert noe på så lenge (sangtid, ms) i forhold til den
/// fremste, regnes som falt ut, og bøttene slutter å vente på den.
pub const SING_ALONG_STALL_MS: f64 = 300.0;
/// Allsang: med flere sangere enn dette holder det ikke at én treffer.
pub const SING_ALONG_SMALL_GROUP: usize = 4;
/// Allsang i en større gruppe: minst én av så mange av dem som høres, må treffe tonen.
pub const SING_ALONG_HIT_SHARE: usize = 4;
/// Stafett: så lenge før og etter strekket sitt (ms) vises tonen til sangeren.
pub const RELAY_EDGE_MS: f64 = 400.0;

/// Party, «dobbel kollekt»: så mye mer teller notene i bolken.
pub const PARTY_DOUBLE: f64 = 2.0;
/// Party, «sistemann får hjelp»: så mye mer får den som ligger sist.
pub const PARTY_HELP: f64 = 1.5;

/// Party: hvordan en note teller.
#[derive(Clone, Copy)]
struct NoteRule {
    weight: f64,
    /// Noten må være truffet nesten helt ut (over [`COMBO_RATIO`]).
    strict: bool,
    /// Ganges med poengene, men ikke med det det er mulig å få.
    help: f64,
}

const PLAIN: NoteRule = NoteRule { weight: 1.0, strict: false, help: 1.0 };

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum SessionError {
    #[error("runden trenger minst én spiller")]
    NoLanes,
    #[error("spiller «{0}» er med flere ganger")]
    DuplicatePlayer(String),
    #[error("spiller «{player}» skal synge stemme {track}, men sangen har bare {parts}")]
    NoSuchTrack {
        player: String,
        track: u32,
        parts: usize,
    },
    #[error(
        "allsang krever at alle synger samme stemme, men «{player}» har stemme {track} og «{first}» har stemme {first_track}"
    )]
    SingAlongTrackMismatch {
        player: String,
        track: u32,
        first: String,
        first_track: u32,
    },
}

/// Hvem som regner for en spiller: tonehøydekjeden og hvilket poengregnskap som får rammene.
struct Mic {
    player_id: String,
    pipeline: PitchPipeline,
    track: usize,
    /// Plassen i `Track::mic_last` (allsang).
    pos: usize,
    /// Har sunget noe i denne runden.
    heard: bool,
    /// Måler forsinkelsen underveis når `follow_latency` er slått på.
    tracker: Option<LatencyTracker>,
}

/// Ett poengregnskap: én per spiller i konkurranse, ett felles i allsang.
struct Track {
    calc: ScoreCalculator,
    /// Party: én regel per note. Tom ellers.
    rules: Vec<NoteRule>,
    players: Vec<String>,
    /// Sum av vekter for alle noter som gir poeng.
    total_weight: f64,
    /// Linjer som kan gi bonus (har noter som gir poeng).
    scorable_lines: usize,
    line_bonus: f64,
    combo: u32,
    max_combo: u32,
    combo_cursor: usize,
    last_emitted: Option<(u32, u32)>,
    /// Allsang: rammer som venter på å slås sammen, per bøtte.
    pending: BTreeMap<i64, Vec<ProcessedPitchFrame>>,
    /// Allsang: sist sette sangtid (ms) per mikrofon, i lanerekkefølge. `None` = ikke levert ennå.
    mic_last: Vec<Option<f64>>,
    /// Allsang: første bøtte som ikke er mating ennå. Rammer før den kom for sent og kastes.
    next_slot: i64,
}

impl Track {
    fn new(song: &Song, part_index: usize, players: Vec<String>) -> Self {
        let calc = ScoreCalculator::new(&song.parts[part_index]);
        let total_weight = calc.notes.iter().map(note_weight).sum();
        let scorable_lines = calc.lines.iter().filter(|l| l.total_beats > 0).count();
        let players_len = players.len();
        Self {
            calc,
            rules: Vec::new(),
            players,
            total_weight,
            scorable_lines,
            line_bonus: 0.0,
            combo: 0,
            max_combo: 0,
            combo_cursor: 0,
            last_emitted: None,
            pending: BTreeMap::new(),
            mic_last: vec![None; players_len],
            next_slot: i64::MIN,
        }
    }

    fn score(&self) -> u32 {
        if self.total_weight <= 0.0 {
            return 0;
        }
        let earned: f64 = self
            .calc
            .notes
            .iter()
            .enumerate()
            .map(|(i, n)| {
                let rule = self.rules.get(i).unwrap_or(&PLAIN);
                let hit = (n.credited_ms / n.duration_ms.max(1e-9)).min(1.0);
                if rule.strict && hit <= COMBO_RATIO {
                    return 0.0;
                }
                note_weight(n) * rule.weight * rule.help * hit
            })
            .sum();
        let points = NOTE_POINTS * earned / self.total_weight + self.line_bonus;
        points.round().clamp(0.0, 10_000.0) as u32
    }

    /// Party: setter reglene. Det er fortsatt 10 000 poeng til sammen.
    fn set_rules(&mut self, rule: impl Fn(u32) -> NoteRule) {
        let notes = &self.calc.notes;
        self.rules = notes.iter().map(|n| rule(n.line_index as u32)).collect();
        let weigh = notes.iter().zip(&self.rules);
        self.total_weight = weigh.map(|(n, r)| note_weight(n) * r.weight).sum();
    }

    /// Mater en ferdig utvalgt ramme til Encore og samler linjer, combo og hendelser.
    fn feed(&mut self, frame: &ProcessedPitchFrame, events: &mut Vec<HostEvent>) {
        let ended = self.calc.process_frame(frame);
        self.after_calc(ended, events);
    }

    fn after_calc(&mut self, ended: Vec<encore_core::LineEndResult>, events: &mut Vec<HostEvent>) {
        self.update_combo();
        for line in ended {
            if self.calc.lines[line.line_index].total_beats == 0 {
                continue; // bare frie noter: ingenting å rangere
            }
            let ratio = f64::from(line.hit_ratio);
            if self.scorable_lines > 0 {
                self.line_bonus += LINE_BONUS_POINTS / self.scorable_lines as f64
                    * (ratio / LINE_FULL_BONUS_RATIO).min(1.0);
            }
            let rating = rate_line(line.hit_ratio, line.silent);
            for p in &self.players {
                events.push(HostEvent::LineRated {
                    player_id: p.clone(),
                    line_index: line.line_index as u32,
                    rating,
                });
            }
        }
        self.emit_score(events);
    }

    /// Combo: hver note som er ferdig, i rekkefølge. Frie noter teller ikke.
    fn update_combo(&mut self) {
        while let Some(n) = self.calc.notes.get(self.combo_cursor) {
            if !n.is_settled {
                break;
            }
            self.combo_cursor += 1;
            if n.note_type == NoteType::Freestyle {
                continue;
            }
            if n.credited_ms / n.duration_ms.max(1e-9) > COMBO_RATIO {
                self.combo += 1;
                self.max_combo = self.max_combo.max(self.combo);
            } else {
                self.combo = 0;
            }
        }
    }

    fn emit_score(&mut self, events: &mut Vec<HostEvent>) {
        let now = (self.score(), self.combo);
        if self.last_emitted != Some(now) {
            self.last_emitted = Some(now);
            for p in &self.players {
                events.push(HostEvent::Score {
                    player_id: p.clone(),
                    score: now.0,
                    combo: now.1,
                });
            }
        }
    }

    /// Allsang: tar imot en ramme fra mikrofon `pos` og mater det som er ferdig.
    ///
    /// En bøtte er ferdig når alle aktive mikrofoner har levert forbi den (hver mikrofon leverer
    /// i rekkefølge). Mikrofoner kommer med ulik forsinkelse og i klumper (mobil: pakker), så
    /// bøtta må vente på den som ligger lengst bak. En mikrofon som ligger mer enn
    /// `SING_ALONG_STALL_MS` bak den fremste (eller aldri har levert), er falt ut og ventes
    /// det ikke på. Rammene fra den, når de kommer, er for sene og kastes.
    fn add_sing_along(
        &mut self,
        pos: usize,
        frame: ProcessedPitchFrame,
        events: &mut Vec<HostEvent>,
    ) {
        let local = frame.mic_local_ms;
        let slot = (local / SING_ALONG_SLOT_MS).floor() as i64;
        let last = &mut self.mic_last[pos];
        *last = Some(last.map_or(local, |l| l.max(local)));
        if slot >= self.next_slot {
            self.pending.entry(slot).or_default().push(frame);
        }
        let front = self
            .mic_last
            .iter()
            .flatten()
            .fold(f64::MIN, |a, b| a.max(*b));
        let watermark = self
            .mic_last
            .iter()
            .map(|l| l.unwrap_or(0.0))
            .filter(|l| *l >= front - SING_ALONG_STALL_MS)
            .fold(f64::MAX, f64::min);
        self.flush_slots((watermark / SING_ALONG_SLOT_MS).floor() as i64, events);
    }

    /// Allsang: slå sammen alt som ligger i bøtter eldre enn `before` og mat Encore.
    fn flush_slots(&mut self, before: i64, events: &mut Vec<HostEvent>) {
        self.next_slot = self.next_slot.max(before);
        let due: Vec<i64> = self.pending.range(..before).map(|(k, _)| *k).collect();
        for slot in due {
            let frames = self.pending.remove(&slot).unwrap_or_default();
            if let Some(mut best) = best_frame(frames, self.players.len()) {
                // Felles tid for bøtta, slik at Encore ser jevne steg.
                best.mic_local_ms = (slot + 1) as f64 * SING_ALONG_SLOT_MS;
                self.feed(&best, events);
            }
        }
    }
}

fn note_weight(n: &encore_core::scoring::TrackedNote) -> f64 {
    match n.note_type {
        NoteType::Freestyle => 0.0,
        NoteType::Golden | NoteType::RapGolden => GOLDEN_WEIGHT * f64::from(n.duration_beats),
        NoteType::Regular | NoteType::Rap => f64::from(n.duration_beats),
    }
}

fn rate_line(ratio: f32, silent: bool) -> LineRating {
    if silent {
        return LineRating::Poor;
    }
    match encore_core::LineRating::from_hit_ratio(ratio) {
        Some(encore_core::LineRating::Perfect) => LineRating::Perfect,
        Some(encore_core::LineRating::Great) => LineRating::Great,
        Some(encore_core::LineRating::Good) => LineRating::Good,
        None if ratio >= 0.25 => LineRating::Ok,
        None => LineRating::Poor,
    }
}

/// Beste ramme blant mikrofonene i én bøtte: treff først, så stemme, så ramme i en aktiv note,
/// så høyest volum (volumet teller for Encores bro over hull).
///
/// Er de flere enn [`SING_ALONG_SMALL_GROUP`], teller treffet bare når minst en fjerdedel av dem
/// som høres, treffer. Ellers ville én av 30 nesten alltid truffet, og vinduet fylt seg selv.
fn best_frame(mut frames: Vec<ProcessedPitchFrame>, singers: usize) -> Option<ProcessedPitchFrame> {
    if singers > SING_ALONG_SMALL_GROUP {
        let hits = frames.iter().filter(|f| f.is_hit).count();
        let heard = frames.iter().filter(|f| f.is_voicing).count();
        if hits * SING_ALONG_HIT_SHARE < heard {
            frames.retain(|f| !f.is_hit);
        }
    }
    frames.into_iter().max_by(|a, b| {
        let key = |f: &ProcessedPitchFrame| (f.is_hit, f.is_voicing, f.active_note.is_some());
        key(a).cmp(&key(b)).then(
            a.rms
                .partial_cmp(&b.rms)
                .unwrap_or(std::cmp::Ordering::Equal),
        )
    })
}

/// PsalmStar sin treffregel. Encore rundet tonen til hele halvtoner og la til ett halvtone på
/// innsatsen; her måles den brøkdelte tonen mot noten, oktavfritt, med toleransen som gitt.
/// Rap krever bare stemme. Frie noter gir ikke poeng og tegnes ikke som treff.
fn is_hit(frame: &ProcessedPitchFrame, tolerance: f32) -> bool {
    let Some(note) = &frame.active_note else {
        return false;
    };
    if !frame.is_voicing {
        return false;
    }
    match note.note_type {
        NoteType::Freestyle => false,
        NoteType::Rap | NoteType::RapGolden => true,
        NoteType::Regular | NoteType::Golden => {
            octave_free_distance(frame.filtered_midi, (note.pitch + ULTRASTAR_TO_MIDI) as f32)
                <= tolerance
        }
    }
}

fn pitch_result(frame: &PitchFrame, midi: f32) -> PitchResult {
    let semitone = midi.round() as i32;
    PitchResult {
        frequency: midi_to_frequency(midi),
        clarity: frame.clarity,
        rms: frame.rms,
        midi_note: midi,
        semitone,
        cents_offset: (midi - semitone as f32) * 100.0,
        note_name: note_name_static(semitone),
        timestamp_ms: Some(frame.t),
    }
}

/// Linjene det er poeng å få for: numrene deres, og når de synges.
fn scored_lines(lines: &[encore_core::Line]) -> (Vec<usize>, Vec<LineSpan>) {
    let scored = |i: &usize| lines[*i].notes.iter().any(|n| n.note_type != NoteType::Freestyle);
    (0..lines.len())
        .filter(scored)
        .map(|i| {
            let notes = &lines[i].notes;
            (i, LineSpan { start_ms: notes[0].start_ms, end_ms: notes[notes.len() - 1].end_ms })
        })
        .unzip()
}

/// Sangen slik den gir poeng til én som ikke synger linjene i `others`.
fn without_lines(song: &Song, part: usize, others: impl Iterator<Item = usize>) -> Song {
    let mut own = song.clone();
    for i in others {
        for n in &mut own.parts[part].lines[i].notes {
            n.note_type = NoteType::Freestyle;
        }
    }
    own
}

pub struct ScoringSession {
    song: Song,
    tolerance: f32,
    mode: GameMode,
    /// Stafett: hvem som har hvilke linjer. Tom ellers.
    legs: Vec<RelayLeg>,
    /// Party: utfordringene og lagene.
    party: Option<PartyPlan>,
    /// Party: så mange av bolkene er startet.
    turns_begun: usize,
    team_scores: Vec<u32>,
    titles: Titles,
    mics: Vec<Mic>,
    tracks: Vec<Track>,
    finished: bool,
}

impl ScoringSession {
    /// `lanes`: hvem som synger hvilken stemme. I allsang (`GameMode::SingAlong`) deler alle
    /// ett felles poengregnskap og må synge samme stemme (ellers `SingAlongTrackMismatch`);
    /// ellers har hver spiller sitt eget.
    pub fn new(
        song: Song,
        lanes: &[Lane],
        difficulty: Difficulty,
        mode: GameMode,
        titles: Titles,
    ) -> Result<Self, SessionError> {
        if lanes.is_empty() {
            return Err(SessionError::NoLanes);
        }
        let mut seen = HashSet::new();
        for lane in lanes {
            if !seen.insert(lane.player.id.as_str()) {
                return Err(SessionError::DuplicatePlayer(lane.player.id.clone()));
            }
            if lane.track_index as usize >= song.parts.len() {
                return Err(SessionError::NoSuchTrack {
                    player: lane.player.id.clone(),
                    track: lane.track_index,
                    parts: song.parts.len(),
                });
            }
        }
        let sing_along = mode == GameMode::SingAlong;
        if sing_along {
            let first = &lanes[0];
            if let Some(other) = lanes.iter().find(|l| l.track_index != first.track_index) {
                return Err(SessionError::SingAlongTrackMismatch {
                    player: other.player.id.clone(),
                    track: other.track_index,
                    first: first.player.id.clone(),
                    first_track: first.track_index,
                });
            }
        }
        let mut tracks = Vec::new();
        let mut mics = Vec::new();
        if sing_along {
            let part = lanes[0].track_index as usize;
            tracks.push(Track::new(
                &song,
                part,
                lanes.iter().map(|l| l.player.id.clone()).collect(),
            ));
        }
        for (pos, lane) in lanes.iter().enumerate() {
            let part_index = if sing_along {
                lanes[0].track_index
            } else {
                lane.track_index
            } as usize;
            if !sing_along {
                tracks.push(Track::new(&song, part_index, vec![lane.player.id.clone()]));
            }
            let config = PipelineConfig {
                mic_latency_ms: lane.player.latency_ms,
                octave_tolerance: true,
                // Treffregelen er PsalmStars egen (`is_hit`); denne brukes ikke.
                tolerance: tolerance_semitones(difficulty),
                allow_onset_scoop: false,
                part_index,
            };
            mics.push(Mic {
                player_id: lane.player.id.clone(),
                pipeline: PitchPipeline::new(config),
                track: if sing_along { 0 } else { tracks.len() - 1 },
                pos,
                heard: false,
                tracker: None,
            });
        }
        Ok(Self {
            song,
            tolerance: tolerance_semitones(difficulty),
            mode,
            legs: Vec::new(),
            party: None,
            turns_begun: 0,
            team_scores: Vec::new(),
            titles,
            mics,
            tracks,
            finished: false,
        })
    }

    /// Stafett: deler linjene mellom sangerne. Hver sanger får poeng bare av sine egne linjer, og de
    /// er verdt 10 000 til sammen, uansett hvor mange som deler salmen. Kalles før første ramme.
    pub fn plan_relay(&mut self, seed: u64) -> Result<&[RelayLeg], ModeError> {
        let part = self.mics[0].pipeline.config.part_index;
        let lines = &self.song.parts[part].lines;
        let (numbers, spans) = scored_lines(lines);
        let ids: Vec<String> = self.mics.iter().map(|m| m.player_id.clone()).collect();
        let config = PassMicConfig::for_everyone(spans.len(), ids.len());
        let plan = plan_pass_mic(&spans, &ids, seed, &config)?;
        for m in &mut self.mics {
            let others = numbers.iter().enumerate().filter(|(k, _)| plan.singer_for_line(*k) != Some(m.player_id.as_str()));
            let own = without_lines(&self.song, part, others.map(|(_, &i)| i));
            m.pipeline.config.part_index = part;
            self.tracks[m.track] = Track::new(&own, part, vec![m.player_id.clone()]);
        }
        self.legs = plan
            .segments
            .iter()
            .map(|s| RelayLeg {
                player_id: s.player_id.clone(),
                first_line: numbers[s.first_line] as u32,
                last_line: numbers[s.last_line] as u32,
                start_ms: s.start_ms,
                end_ms: s.end_ms,
                notice_ms: s.notice_at_ms.unwrap_or(0.0),
            })
            .collect();
        Ok(&self.legs)
    }

    /// Party: trekker utfordringene, og lagene når `teams` er satt. Hver sanger får poeng bare av
    /// linjene sine, og de er verdt 10 000 til sammen. Kalles før første ramme.
    pub fn plan_party(&mut self, teams: bool, seed: u64) -> Result<&PartyPlan, ModeError> {
        let part = self.mics[0].pipeline.config.part_index;
        let (numbers, spans) = scored_lines(&self.song.parts[part].lines);
        let ids: Vec<String> = self.mics.iter().map(|m| m.player_id.clone()).collect();
        let mut plan = plan_party(&spans, &ids, teams, seed)?;
        let number = |k: &mut u32| *k = numbers[*k as usize] as u32;
        for t in &mut plan.turns {
            number(&mut t.first_line);
            number(&mut t.last_line);
            for p in &mut t.parts {
                number(&mut p.first_line);
                number(&mut p.last_line);
            }
        }
        for m in &mut self.mics {
            let parts = plan.turns.iter().flat_map(|t| &t.parts);
            let others = parts
                .filter(|p| !p.player_ids.contains(&m.player_id))
                .flat_map(|p| p.first_line as usize..=p.last_line as usize);
            let own = without_lines(&self.song, part, others);
            m.pipeline.config.part_index = part;
            let mut track = Track::new(&own, part, vec![m.player_id.clone()]);
            track.set_rules(|line| {
                let turn = plan.turns.iter().find(|t| (t.first_line..=t.last_line).contains(&line));
                match turn.map(|t| t.kind) {
                    Some(PartyKind::Double) => NoteRule { weight: PARTY_DOUBLE, ..PLAIN },
                    Some(PartyKind::AllOrNothing) => NoteRule { strict: true, ..PLAIN },
                    _ => PLAIN,
                }
            });
            self.tracks[m.track] = track;
        }
        self.team_scores = vec![0; plan.teams.len()];
        Ok(self.party.insert(plan))
    }

    /// Party: når en bolk med hjelp starter, får den (eller laget) som ligger sist, mer for notene der.
    fn begin_turns(&mut self, song_ms: f64) {
        let Some(plan) = &self.party else { return };
        while let Some(turn) = plan.turns.get(self.turns_begun) {
            if song_ms < turn.start_ms {
                return;
            }
            self.turns_begun += 1;
            if turn.kind != PartyKind::HelpLast {
                continue;
            }
            let score = |id: &String| self.score_of(id).unwrap_or(0);
            let groups: Vec<(u32, Vec<&String>)> = if plan.teams.is_empty() {
                self.mics.iter().map(|m| (score(&m.player_id), vec![&m.player_id])).collect()
            } else {
                let sums = self.team_averages();
                plan.teams.iter().zip(sums).map(|(t, s)| (s, t.iter().collect())).collect()
            };
            let least = groups.iter().map(|g| g.0).min();
            let helped: HashSet<&String> = groups.into_iter().filter(|g| Some(g.0) == least).flat_map(|g| g.1).collect();
            for track in &mut self.tracks {
                if !track.players.iter().any(|p| helped.contains(p)) {
                    continue;
                }
                for (n, rule) in track.calc.notes.iter().zip(&mut track.rules) {
                    if (turn.first_line..=turn.last_line).contains(&(n.line_index as u32)) {
                        rule.help = PARTY_HELP;
                    }
                }
            }
        }
    }

    /// Snittet på hvert lag.
    fn team_averages(&self) -> Vec<u32> {
        let teams = self.party.as_ref().map_or(&[][..], |p| &p.teams);
        teams.iter().map(|team| self.heard_average(|m| team.contains(&m.player_id))).collect()
    }

    /// Snittet av dem som hører til. Den som aldri er hørt (mobilen falt ut), trekker ikke snittet
    /// ned. Er ingen hørt, er det 0.
    fn heard_average(&self, among: impl Fn(&Mic) -> bool) -> u32 {
        let heard = self.mics.iter().filter(|m| m.heard && among(m));
        let scores: Vec<u32> = heard.map(|m| self.tracks[m.track].score()).collect();
        let sum: f64 = scores.iter().map(|s| f64::from(*s)).sum();
        (sum / scores.len().max(1) as f64).round() as u32
    }

    /// Party i lag: poengene til lagene, når de er endret siden sist.
    pub fn team_scores(&mut self) -> Option<HostEvent> {
        let now = self.team_averages();
        if now == self.team_scores {
            return None;
        }
        self.team_scores.clone_from(&now);
        Some(HostEvent::TeamScores { scores: now })
    }

    /// Stafett og party: er det (nesten) turen til denne sangeren nå? Ellers synger alle hele tiden.
    fn on_turn(&self, player_id: &str, song_ms: f64) -> bool {
        let near = |from: f64, to: f64| (from - RELAY_EDGE_MS..=to + RELAY_EDGE_MS).contains(&song_ms);
        if let Some(plan) = &self.party {
            let mut parts = plan.turns.iter().filter(|t| near(t.start_ms, t.end_ms)).peekable();
            return parts.peek().is_none()
                || parts.any(|t| {
                    let mine = |p: &&psalmstar_protocol::PartyPart| p.player_ids.iter().any(|x| x == player_id);
                    t.parts.is_empty() || t.parts.iter().filter(mine).any(|p| near(p.start_ms, p.end_ms))
                });
        }
        self.legs.is_empty()
            || self.legs.iter().any(|l| l.player_id == player_id && near(l.start_ms, l.end_ms))
    }

    /// Oppdaterer inngangsforsinkelsen etter kalibrering.
    pub fn set_latency(&mut self, player_id: &str, latency_ms: f64) {
        if let Some(m) = self.mics.iter_mut().find(|m| m.player_id == player_id) {
            m.pipeline.config.mic_latency_ms = latency_ms;
        }
    }

    /// Slår på måling av forsinkelsen underveis (se [`crate::latency`]). Verdiene spillerne starter
    /// med, gjelder til det er sunget nok.
    pub fn follow_latency(&mut self) {
        for m in &mut self.mics {
            m.tracker = Some(LatencyTracker::new(
                &self.song,
                m.pipeline.config.part_index,
                m.pipeline.config.mic_latency_ms,
            ));
        }
    }

    /// Forsinkelsen som trekkes fra nå (ms).
    pub fn latency_of(&self, player_id: &str) -> Option<f64> {
        let mic = self.mics.iter().find(|m| m.player_id == player_id)?;
        Some(mic.pipeline.config.mic_latency_ms)
    }

    pub fn is_finished(&self) -> bool {
        self.finished
    }

    /// Nåværende poengsum for en spiller (felles i allsang).
    pub fn score_of(&self, player_id: &str) -> Option<u32> {
        let mic = self.mics.iter().find(|m| m.player_id == player_id)?;
        Some(self.tracks[mic.track].score())
    }

    pub fn combo_of(&self, player_id: &str) -> Option<u32> {
        let mic = self.mics.iter().find(|m| m.player_id == player_id)?;
        Some(self.tracks[mic.track].combo)
    }

    pub fn max_combo_of(&self, player_id: &str) -> Option<u32> {
        let mic = self.mics.iter().find(|m| m.player_id == player_id)?;
        Some(self.tracks[mic.track].max_combo)
    }

    /// Tar imot én ramme. `frame.t` er vertens sangklokke; spillerens `latency_ms` trekkes fra her.
    /// Ukjente spillere og rammer etter `finish` gir ingen hendelser.
    pub fn process_frame(&mut self, frame: &PitchFrame) -> Vec<HostEvent> {
        let mut events = Vec::new();
        if self.finished {
            return events;
        }
        let Some(at) = self
            .mics
            .iter()
            .position(|m| m.player_id == frame.player_id)
        else {
            return events;
        };
        let latency = self.mics[at].pipeline.config.mic_latency_ms;
        self.begin_turns(frame.t - latency);
        let on_turn = self.on_turn(&frame.player_id, frame.t - latency);
        let mic = &mut self.mics[at];
        let pitch = frame
            .midi
            .filter(|m| m.is_finite())
            .map(|m| pitch_result(frame, m));
        let before = mic.pipeline.config.mic_latency_ms;
        let mut processed = mic.pipeline.process_frame_with_level(
            pitch.as_ref(),
            Some(frame.rms),
            frame.t,
            Some(&self.song),
        );
        processed.is_hit = is_hit(&processed, self.tolerance);
        mic.heard |= processed.is_voicing && on_turn;
        if let (Some(tracker), Some(p), true) =
            (&mut mic.tracker, &pitch, processed.is_voicing && on_turn)
        {
            // Gjelder fra neste ramme. Encore gir ikke poeng for sangtid som alt er regnet.
            if let Some(ms) = tracker.push(frame.t, p.midi_note, before) {
                mic.pipeline.config.mic_latency_ms = ms;
            }
        }

        // I stafett kan mobilen til den som venter, høre den som synger. Det skal ikke tegnes.
        if on_turn {
            events.push(HostEvent::Pitch {
                player_id: mic.player_id.clone(),
                song_ms: processed.mic_local_ms,
                // Oktaven er allerede flyttet inn til notebjelken (`display_pitch` er i UltraStar-tone).
                midi: processed
                    .is_voicing
                    .then_some(processed.display_pitch + ULTRASTAR_TO_MIDI as f32),
                hit: processed.is_hit,
            });
        }

        let track = &mut self.tracks[mic.track];
        if self.mode == GameMode::SingAlong {
            track.add_sing_along(mic.pos, processed, &mut events);
        } else {
            track.feed(&processed, &mut events);
        }
        events
    }

    /// Sangen er slutt: gjør opp resten og gir `Finished`. Kan kalles flere ganger; bare første gir hendelser.
    pub fn finish(&mut self) -> Vec<HostEvent> {
        let mut events = Vec::new();
        if self.finished {
            return events;
        }
        self.finished = true;
        for track in &mut self.tracks {
            track.flush_slots(i64::MAX, &mut events);
            let ended = track.calc.settle_all();
            track.after_calc(ended, &mut events);
        }
        // Stafett med flere sangere enn linjer: den som ikke fikk noe strekk, er ikke med i resultatet.
        let had_a_turn =
            |m: &&Mic| self.legs.is_empty() || self.legs.iter().any(|l| l.player_id == m.player_id);
        let results = self
            .mics
            .iter()
            .filter(had_a_turn)
            .map(|m| {
                let score = self.tracks[m.track].score();
                PlayerResult {
                    player_id: m.player_id.clone(),
                    score,
                    title: self.titles.title_for(score).to_string(),
                }
            })
            .collect::<Vec<_>>();
        let together = matches!(self.mode, GameMode::SingAlong | GameMode::Teams)
            .then(|| self.heard_average(|_| true));
        events.extend(self.team_scores());
        events.push(HostEvent::Finished { results, together });
        events
    }
}
