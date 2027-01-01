//! Party: salmen deles i bolker på rundt tjue sekunder, og hver bolk får sin utfordring.
//!
//! Planen trekkes her, med frø. Poengreglene ligger i [`crate::ScoringSession`], og tekstene i
//! `content/party.nb.json` (`variant` velger mellom dem).

use psalmstar_protocol::{PartyKind, PartyPart, PartyPlan, PartyTurn};

use super::pass_mic::LineSpan;
use super::rng::SeededRng;
use super::{check_unique, ModeError};

/// Så lang er en bolk omtrent (ms).
pub const TURN_MS: f64 = 20_000.0;
/// Så lenge før en bolk starter, varsles utfordringen (ms).
pub const NOTICE_MS: f64 = 4_000.0;
/// Grensen mellom to bolker kan flyttes så langt (ms) for å treffe en pust i salmen.
const SLACK_MS: f64 = 6_000.0;

/// De fire typene. Alle kommer før noen kommer igjen.
const FAMILIES: [&[PartyKind]; 4] = [
    &[PartyKind::Double, PartyKind::AllOrNothing, PartyKind::HelpLast],
    &[PartyKind::NoLyrics, PartyKind::NoNotes],
    &[PartyKind::Antiphon, PartyKind::Swap, PartyKind::Lottery],
    &[PartyKind::Style],
];

/// Passer utfordringen her? I den første bolken må alle få se tekst og noter, og ingen ligger sist ennå.
fn fits(kind: PartyKind, first: bool, lines: usize, singers: usize) -> bool {
    match kind {
        PartyKind::HelpLast => !first && singers > 1,
        PartyKind::NoLyrics | PartyKind::NoNotes => !first,
        PartyKind::Antiphon | PartyKind::Swap | PartyKind::Lottery => lines > 1 && singers > 1,
        PartyKind::Double | PartyKind::AllOrNothing | PartyKind::Style => true,
    }
}

/// Første linje i hver bolk. Hver bolk har minst to linjer når salmen er lang nok.
fn cuts(lines: &[LineSpan]) -> Vec<usize> {
    let (from, to) = (lines[0].start_ms, lines[lines.len() - 1].end_ms);
    let n = (((to - from) / TURN_MS).round() as usize).clamp(1, (lines.len() / 2).max(1));
    let mut out = vec![0];
    for k in 1..n {
        let ideal = from + (to - from) * k as f64 / n as f64;
        let low = out[k - 1] + 2;
        let high = lines.len() - 2 * (n - k);
        // Nærmest det jevne, men en pause i salmen veier opp for litt skjevhet.
        let cost = |i: usize| {
            let off = (lines[i].start_ms - ideal).abs();
            let pause = lines[i].start_ms - lines[i - 1].end_ms;
            off - pause.clamp(0.0, SLACK_MS)
        };
        let best = (low..=high).min_by(|&a, &b| cost(a).total_cmp(&cost(b)));
        out.push(best.unwrap_or(low));
    }
    out
}

/// To tilfeldige halvdeler.
fn halves(ids: &[String], rng: &mut SeededRng) -> [Vec<String>; 2] {
    let mut order = ids.to_vec();
    rng.shuffle(&mut order);
    let rest = order.split_off(order.len().div_ceil(2));
    [order, rest]
}

/// Trekker en plan. `lines` er bare linjene det er poeng å få for; `first_line` og `last_line` i
/// planen er plasser i den lista. Med `teams` deles alle i to lag.
pub fn plan_party(
    lines: &[LineSpan],
    ids: &[String],
    teams: bool,
    seed: u64,
) -> Result<PartyPlan, ModeError> {
    if lines.is_empty() {
        return Err(ModeError::NoLines);
    }
    let min = if teams { 2 } else { 1 };
    if ids.len() < min {
        return Err(ModeError::TooFewPlayers { min, got: ids.len() });
    }
    check_unique(ids)?;
    let mut rng = SeededRng::new(seed);
    let teams: Vec<Vec<String>> = if teams {
        halves(ids, &mut rng).to_vec()
    } else {
        Vec::new()
    };

    let cuts = cuts(lines);
    let mut bag: Vec<usize> = Vec::new();
    let mut last_family = usize::MAX;
    let mut used: Vec<PartyKind> = Vec::new();
    let mut turns = Vec::with_capacity(cuts.len());
    for (k, &first) in cuts.iter().enumerate() {
        let last = cuts.get(k + 1).map_or(lines.len(), |c| *c) - 1;
        let count = last - first + 1;
        let fitting = |f: usize| -> Vec<PartyKind> {
            let ok = |x: &&PartyKind| fits(**x, k == 0, count, ids.len());
            FAMILIES[f].iter().filter(ok).copied().collect()
        };
        if bag.is_empty() {
            bag = (0..FAMILIES.len()).collect();
            rng.shuffle(&mut bag);
        }
        let usable = |f: usize| f != last_family && !fitting(f).is_empty();
        // Passer ingen av dem som er igjen, tas en av de andre. Poengkaos passer alltid.
        let family = match bag.iter().position(|&f| usable(f)) {
            Some(at) => bag.remove(at),
            None => (0..FAMILIES.len()).find(|&f| usable(f)).unwrap_or(0),
        };
        last_family = family;
        let mut kinds = fitting(family);
        rng.shuffle(&mut kinds);
        // Den som er brukt færrest ganger.
        kinds.sort_by_key(|x| used.iter().filter(|u| *u == x).count());
        let kind = kinds[0];
        used.push(kind);

        let mut sides = match kind {
            PartyKind::Antiphon | PartyKind::Swap if !teams.is_empty() => teams.clone(),
            PartyKind::Antiphon | PartyKind::Swap | PartyKind::Lottery => {
                halves(ids, &mut rng).to_vec()
            }
            _ => Vec::new(),
        };
        if !sides.is_empty() && rng.below(2) == 1 {
            sides.reverse();
        }
        // Vekselsang bytter for hver linje, de andre én gang på midten.
        let step = if kind == PartyKind::Antiphon { 1 } else { count.div_ceil(2) };
        let parts = if sides.is_empty() {
            Vec::new()
        } else {
            (first..=last)
                .step_by(step)
                .enumerate()
                .map(|(i, a)| {
                    let b = (a + step - 1).min(last);
                    PartyPart {
                        player_ids: sides[i % 2].clone(),
                        first_line: a as u32,
                        last_line: b as u32,
                        start_ms: lines[a].start_ms,
                        end_ms: lines[b].end_ms,
                    }
                })
                .collect()
        };
        turns.push(PartyTurn {
            kind,
            variant: rng.below(1 << 16) as u32,
            first_line: first as u32,
            last_line: last as u32,
            start_ms: lines[first].start_ms,
            end_ms: lines[last].end_ms,
            notice_ms: if k == 0 { 0.0 } else { (lines[first].start_ms - NOTICE_MS).max(0.0) },
            parts,
        });
    }
    Ok(PartyPlan { turns, teams })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lines(n: usize) -> Vec<LineSpan> {
        (0..n)
            .map(|i| LineSpan { start_ms: 3_000.0 + i as f64 * 5_000.0, end_ms: 7_500.0 + i as f64 * 5_000.0 })
            .collect()
    }
    fn ids(n: usize) -> Vec<String> {
        (0..n).map(|i| format!("p{i}")).collect()
    }

    #[test]
    fn turns_cover_every_line_once_and_keep_the_rules() {
        for seed in 0..400 {
            for (n, singers, teams) in [(1, 2, true), (3, 2, false), (12, 4, false), (16, 30, true), (40, 7, true), (12, 1, false)] {
                let p = plan_party(&lines(n), &ids(singers), teams, seed).unwrap();
                let mut next = 0;
                for (k, t) in p.turns.iter().enumerate() {
                    assert_eq!(t.first_line, next);
                    next = t.last_line + 1;
                    let count = (t.last_line - t.first_line + 1) as usize;
                    assert!(fits(t.kind, k == 0, count, singers), "{t:?}");
                    assert!(k == 0 || t.kind != p.turns[k - 1].kind);
                    if t.parts.is_empty() {
                        continue;
                    }
                    let mut line = t.first_line;
                    for part in &t.parts {
                        assert_eq!(part.first_line, line);
                        line = part.last_line + 1;
                    }
                    assert_eq!(line, next);
                    // Alle får synge noe i bolken.
                    for id in ids(singers) {
                        assert!(t.parts.iter().any(|x| x.player_ids.contains(&id)));
                    }
                }
                assert_eq!(next as usize, n);
                if teams {
                    assert!(p.teams[0].len().abs_diff(p.teams[1].len()) <= 1);
                }
            }
        }
    }

    #[test]
    fn all_four_families_come_before_any_comes_back() {
        for seed in 0..200 {
            let p = plan_party(&lines(16), &ids(4), false, seed).unwrap();
            assert_eq!(p.turns.len(), 4);
            for f in FAMILIES {
                assert_eq!(p.turns.iter().filter(|t| f.contains(&t.kind)).count(), 1, "frø {seed}");
            }
        }
    }

    #[test]
    fn a_turn_starts_after_a_pause_when_one_is_near() {
        let mut l = lines(8);
        assert_eq!(cuts(&l), vec![0, 4]);
        for s in &mut l[3..] {
            s.start_ms += 3_000.0;
            s.end_ms += 3_000.0;
        }
        assert_eq!(cuts(&l), vec![0, 3]);
    }
}
