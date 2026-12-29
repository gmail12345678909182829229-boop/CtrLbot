//! Replaces the app by a newer one from the update address, when the user asks for it in the page.
use crate::http;
use ctrlbot::*;
use sha2::{Digest, Sha256};
use std::{fs, process::Command};

fn numbers(version: &str) -> Vec<u32> { version.split('.').map(|n| n.parse().unwrap_or(0)).collect() }

/// Downloads the installer, checks it and starts it. False when there is nothing to do or it failed.
pub fn run() -> bool { try_run().is_some() }

fn try_run() -> Option<()> {
    if UPDATES.is_empty() { return None }
    let release: serde_json::Value = serde_json::from_slice(&http::get(&format!("{UPDATES}/version.json"), 30, 1_000_000)?).ok()?;
    // The file people download never changes, so that Windows gets to know it: newer versions come in another one.
    let next = &release["next"];
    let version = next["version"].as_str().filter(|v| v.bytes().all(|b| b.is_ascii_digit() || b == b'.'))?;
    if numbers(version) <= numbers(VERSION) { return None }
    let bytes = http::get(&format!("{UPDATES}/CtrLbot-Update.exe?v={version}"), 180, 60_000_000)?;
    let print: String = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
    if !print.eq_ignore_ascii_case(next["sha256"].as_str()?) { return None }
    let folder = ROOT.join("update");
    fs::create_dir_all(&folder).ok()?;
    let setup = folder.join("CtrLbot-Update.exe");
    fs::write(&setup, bytes).ok()?;
    Command::new(setup).arg("--update").spawn().ok().map(|_| ())
}
