//! Lydsjekken: storskjermen spiller en kjent fanfare, og hver mobil sender tonehøydene den hører.
//! Her finnes fanfaren igjen, og avviket i tid er forsinkelsen (høyttaler, luft og mikrofon).
//! Ren logikk: ingen klokke og ingen I/O. Målingen under sang ligger i [`crate::latency`].

use psalmstar_protocol::PitchFrame;

use crate::difficulty::octave_free_distance;

/// Største forsinkelse lydsjekken finner. Bluetooth og TV kan være trege.
pub const MAX_SYNC_MS: f64 = 1000.0;
/// Leter litt utenfor på begge sider, så et svar på kanten kan avvises.
const FROM_MS: f64 = -100.0;
const TO_MS: f64 = 1150.0;
const STEP_MS: f64 = 5.0;
/// Andelen av fanfaren som må være hørt riktig, og hvor mye bedre svaret må være enn det nest beste.
const MIN_MATCH: f64 = 0.4;
const MIN_LEAD: f64 = 0.12;
/// Svar nærmere enn dette regnes som samme topp.
const PEAK_MS: f64 = 130.0;
/// Målingen kommer så mye for sent ut, fordi orgeltonene bruker litt tid på å bygge seg opp og klinge
/// ut (se `lydsjekk.test.ts`).
const BIAS_MS: f64 = 17.0;
/// Så mye av fanfaren (ms) må mobilen ha levert målinger for.
const MIN_HEARD: f64 = 0.6;

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncNote {
    pub midi: f32,
    pub start_ms: f64,
    pub end_ms: f64,
}

/// Forsinkelsen i ms, eller `None` når fanfaren ikke ble funnet sikkert nok. `t` i rammene er
/// tiden i fanfaren slik klokka på storskjermen mener den høres.
pub fn find_delay(notes: &[SyncNote], frames: &[PitchFrame]) -> Option<f64> {
    let mut frames: Vec<(f64, Option<f32>)> = frames
        .iter()
        .filter(|f| f.t.is_finite())
        .map(|f| (f.t, f.midi.filter(|m| m.is_finite())))
        .collect();
    frames.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut gaps: Vec<f64> = frames.windows(2).map(|w| w[1].0 - w[0].0).collect();
    gaps.sort_by(f64::total_cmp);
    let gap = gaps.get(gaps.len() / 2).copied()?.max(1.0);
    let length: f64 = notes.iter().map(|n| n.end_ms - n.start_ms).sum();
    let needed = MIN_HEARD * length / gap;

    let fit = |lag: f64| -> f64 {
        let (mut within, mut hits) = (0u32, 0u32);
        for &(t, midi) in &frames {
            let at = t - lag;
            let i = notes.partition_point(|n| n.end_ms <= at);
            let Some(n) = notes.get(i).filter(|n| n.start_ms <= at) else {
                continue;
            };
            within += 1;
            hits += u32::from(midi.is_some_and(|m| octave_free_distance(m, n.midi) <= 0.7));
        }
        if f64::from(within) < needed {
            0.0
        } else {
            f64::from(hits) / f64::from(within)
        }
    };
    let steps = ((TO_MS - FROM_MS) / STEP_MS) as usize;
    let fits: Vec<(f64, f64)> = (0..=steps)
        .map(|i| FROM_MS + i as f64 * STEP_MS)
        .map(|lag| (lag, fit(lag)))
        .collect();
    let &(peak, top) = fits.iter().max_by(|a, b| a.1.total_cmp(&b.1))?;
    let second = fits
        .iter()
        .filter(|(lag, _)| (lag - peak).abs() > PEAK_MS)
        .map(|f| f.1)
        .fold(0.0, f64::max);
    if top < MIN_MATCH || top - second < MIN_LEAD {
        return None;
    }
    // Midten av toppen: snittet av svarene som er nesten like gode.
    let near: Vec<f64> = fits
        .iter()
        .filter(|(lag, f)| (lag - peak).abs() <= PEAK_MS && *f >= top - 0.03)
        .map(|f| f.0)
        .collect();
    let ms = near.iter().sum::<f64>() / near.len() as f64 - BIAS_MS;
    (ms <= MAX_SYNC_MS).then_some(ms.max(0.0))
}
