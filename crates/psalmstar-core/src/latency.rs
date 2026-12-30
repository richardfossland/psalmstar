//! Måler forsinkelsen til en sanger mens det synges: hvor mye må tonene flyttes i tid for å passe
//! best med notene? Tar med alt på veien (høyttaler, luft, mikrofon, nettleser), som ingen lyd-API
//! oppgir fullt ut. Ren logikk: ingen klokke og ingen I/O.

use std::collections::VecDeque;

use encore_core::{NoteType, Song};

use crate::difficulty::octave_free_distance;
use crate::song_view::ULTRASTAR_TO_MIDI;

/// Største forsinkelse vi retter for når vi ikke vet noe fra før. Mer enn dette er heller en sanger
/// som ligger etter. Har lydsjekken funnet en større, leter vi rundt den.
pub const MAX_LATENCY_MS: f64 = 350.0;
/// Hvor langt fra startverdien vi leter når den er stor.
const AROUND_MS: f64 = 150.0;
/// Vi leter litt lenger enn grensa, så et svar på kanten kan avvises som usikkert.
const EDGE_MS: f64 = 70.0;
const STEP_MS: f64 = 10.0;
/// Så mye sang trengs før første svar, og mellom hvert nytt.
const MIN_VOICED: usize = 150;
const EVERY_VOICED: usize = 100;
/// Bare den siste sangen teller (rundt et halvt minutt med stemme).
const KEEP: usize = 1500;
/// Andelen toner som må stemme ved beste svar, og hvor mye dårligere det må være 150 ms unna.
const MIN_MATCH: f64 = 0.5;
const MIN_CONTRAST: f64 = 0.08;
/// Mindre endringer enn dette merkes ikke.
const MIN_CHANGE_MS: f64 = 15.0;

struct Target {
    start_ms: f64,
    end_ms: f64,
    midi: f32,
}

pub struct LatencyTracker {
    notes: Vec<Target>,
    /// Minste og største svar.
    range: (f64, f64),
    /// (rå sangtid, tone) for rammer med stemme.
    sung: VecDeque<(f64, f32)>,
    since: usize,
}

impl LatencyTracker {
    /// `start_ms`: forsinkelsen spilleren starter med.
    pub fn new(song: &Song, part_index: usize, start_ms: f64) -> Self {
        let notes = song.parts[part_index]
            .lines
            .iter()
            .flat_map(|l| l.notes.iter())
            .filter(|n| matches!(n.note_type, NoteType::Regular | NoteType::Golden))
            .map(|n| Target {
                start_ms: n.start_ms,
                end_ms: n.end_ms,
                midi: (n.pitch + ULTRASTAR_TO_MIDI) as f32,
            })
            .collect();
        Self {
            notes,
            range: if start_ms + AROUND_MS > MAX_LATENCY_MS {
                ((start_ms - 2.0 * AROUND_MS).max(0.0), start_ms + AROUND_MS)
            } else {
                (0.0, MAX_LATENCY_MS)
            },
            sung: VecDeque::new(),
            since: 0,
        }
    }

    /// Tar imot en ramme med stemme. `t` er sangtiden før noen forsinkelse er trukket fra.
    /// Gir en ny forsinkelse når målingen er sikker og skiller seg fra `current`.
    pub fn push(&mut self, t: f64, midi: f32, current: f64) -> Option<f64> {
        if self.sung.len() == KEEP {
            self.sung.pop_front();
        }
        self.sung.push_back((t, midi));
        self.since += 1;
        if self.sung.len() < MIN_VOICED || self.since < EVERY_VOICED {
            return None;
        }
        self.since = 0;
        self.estimate()
            .filter(|ms| (ms - current).abs() >= MIN_CHANGE_MS)
    }

    /// Hvor godt tonene passer hvis alt er `lag` ms forsinket: 1 er alle riktige.
    fn fit(&self, lag: f64) -> f64 {
        let sum: f64 = self
            .sung
            .iter()
            .map(|&(t, midi)| {
                let at = t - lag;
                let i = self.notes.partition_point(|n| n.end_ms <= at);
                match self.notes.get(i) {
                    Some(n) if n.start_ms <= at => {
                        if octave_free_distance(midi, n.midi) <= 1.0 {
                            1.0
                        } else {
                            0.0
                        }
                    }
                    // Stemme i en pause passer litt dårlig: mange holder siste tone for lenge.
                    _ => 0.3,
                }
            })
            .sum();
        sum / self.sung.len() as f64
    }

    fn estimate(&self) -> Option<f64> {
        let (min, max) = self.range;
        let low = (min - EDGE_MS).max(0.0);
        let steps = ((max + EDGE_MS - low) / STEP_MS) as usize;
        let fits: Vec<f64> = (0..=steps)
            .map(|i| self.fit(low + i as f64 * STEP_MS))
            .collect();
        let (best, &top) = fits.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1))?;
        // Toppen er ofte flat. Midten av den er det beste svaret.
        let near = |i: &usize| fits[*i] >= top - 0.01;
        let from = (0..=best).rev().take_while(near).last()?;
        let to = (best..=steps).take_while(near).last()?;
        let ms = low + (from + to) as f64 / 2.0 * STEP_MS;
        let contrast = [ms - 150.0, ms + 150.0]
            .into_iter()
            .map(|lag| top - self.fit(lag))
            .fold(f64::MAX, f64::min);
        (top >= MIN_MATCH && contrast >= MIN_CONTRAST && (min..=max).contains(&ms)).then_some(ms)
    }
}
