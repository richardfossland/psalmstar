//! PsalmStar-kjernen. Bygger på `encore-core` (parser, tonehøyde, poeng) og legger til
//! PsalmStar sine regler. Kjør `cargo test -p psalmstar-core`.
//!
//! - [`session::ScoringSession`]: `PitchFrame` inn, [`protocol::HostEvent`] ut. Ren logikk.
//! - [`commentary`]: når kommentatoren har noe å si.
//! - [`titles`]: tittel fra poeng (`content/titles.nb.json`).
//! - [`meta`]: `psalmstar.json` med validering.
//! - [`song_view`]: `SongView` fra encore `Song`.
//! - [`song_dir`]: les en sangmappe (`song.txt` + `psalmstar.json`).
//! - [`modes`]: spillmoduser (duell, lag, send videre, turnering, allsang).
//! - [`fake_singer`]: falsk sanger til tester.
//!
//! Regelvalg og avvik fra Encore står i `SCORING.md`.

pub mod commentary;
pub mod difficulty;
pub mod fake_singer;
pub mod latency;
pub mod meta;
pub mod modes;
pub mod session;
pub mod song_dir;
pub mod song_view;
pub mod sync_check;
pub mod titles;

pub use difficulty::tolerance_semitones;
pub use meta::{License, MetaError, Rights, PsalmStarMeta};
pub use session::{ScoringSession, SessionError};
pub use song_dir::{load_song_dir, LoadedSong, SongDirError};
pub use song_view::song_view;
pub use titles::{Titles, TitlesError};

pub use encore_core;
pub use psalmstar_protocol as protocol;
