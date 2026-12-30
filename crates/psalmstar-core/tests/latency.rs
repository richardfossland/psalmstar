//! Målingen av forsinkelse, prøvd med `FakeSinger` på ekte salmer.

use std::path::PathBuf;

use encore_core::Song;
use psalmstar_core::fake_singer::FakeSinger;
use psalmstar_core::{load_song_dir, ScoringSession, Titles};
use psalmstar_protocol::{Difficulty, GameMode, Lane, MicSource, PitchFrame, Player};

const START_MS: f64 = 80.0;

fn song(dir: &str) -> Song {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    load_song_dir(root.join(dir)).unwrap().song
}

/// Synger sangen med gitt forsinkelse. Gir målt forsinkelse og poeng.
fn sing(song: &Song, singer: FakeSinger, delay_ms: f64, follow: bool) -> (f64, u32) {
    let lane = Lane {
        player: Player {
            id: "a".into(),
            name: "a".into(),
            color: "#1d4ed8".into(),
            avatar: "orgel".into(),
            source: MicSource::Phone,
            latency_ms: START_MS,
            connected: true,
        },
        track_index: 0,
    };
    let mut s = ScoringSession::new(song.clone(), &[lane], Difficulty::Medium, GameMode::Duel, Titles::builtin()).unwrap();
    if follow {
        s.follow_latency();
    }
    for f in singer.frames(song, 0, "a") {
        s.process_frame(&PitchFrame { t: f.t + delay_ms, ..f });
    }
    s.finish();
    (s.latency_of("a").unwrap(), s.score_of("a").unwrap())
}

const SONGS: [&str; 6] = [
    "songs/deilig-er-jorden",
    "songs/amazing-grace",
    "songs/kirken-den-er-et-gammelt-hus",
    "songs/joy-to-the-world",
    "songs/abide-with-me",
    "songs/naermere-deg-min-gud",
];

#[test]
fn finds_the_delay_within_30_ms() {
    for dir in SONGS {
        let song = song(dir);
        for delay in [0.0, 150.0, 320.0] {
            {
                let accuracy = 0.75;
                let singer = FakeSinger { accuracy, late_ms: 0.0, ..Default::default() };
                let (ms, score) = sing(&song, singer, delay, true);
                println!("{dir} forsinket {delay}: målt {ms}, poeng {score}");
                assert!((ms - delay).abs() <= 30.0, "{dir} {delay}: målte {ms}");
            }
        }
    }
}

#[test]
fn the_correction_is_worth_points() {
    let song = song("songs/deilig-er-jorden");
    let singer = FakeSinger { accuracy: 1.0, late_ms: 0.0, ..Default::default() };
    let (_, without) = sing(&song, singer, 250.0, false);
    let (_, with) = sing(&song, singer, 250.0, true);
    assert!(with > without + 500, "{without} -> {with}");
}

#[test]
fn a_singer_who_misses_everything_keeps_the_start_value() {
    let song = song("songs/deilig-er-jorden");
    let singer = FakeSinger { accuracy: 0.0, late_ms: 0.0, ..Default::default() };
    assert_eq!(sing(&song, singer, 200.0, true).0, START_MS);
}

#[test]
fn a_monotone_voice_keeps_the_start_value() {
    let song = song("songs/amazing-grace");
    let mut frames = FakeSinger { accuracy: 1.0, late_ms: 0.0, ..Default::default() }.frames(&song, 0, "a");
    for f in &mut frames {
        f.midi = f.midi.map(|_| 61.0);
    }
    let mut t = psalmstar_core::latency::LatencyTracker::new(&song, 0);
    assert!(frames.iter().filter_map(|f| f.midi.map(|m| (f.t, m))).all(|(at, m)| t.push(at, m, START_MS).is_none()));
}
