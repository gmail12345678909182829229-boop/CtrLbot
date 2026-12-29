//! Opening CtrLbot with Windows.
use ctrlbot::*;
use windows::{ApplicationModel::{Activation::ActivationKind, AppInstance, StartupTask, StartupTaskState}, core::*};

/// Waits for Windows on another thread: the one of the window must not.
fn ask<T: Send + 'static>(what: impl FnOnce() -> Result<T> + Send + 'static) -> Option<T> { std::thread::spawn(what).join().ok()?.ok() }
fn task() -> Result<StartupTask> { StartupTask::GetAsync(h!("CtrLbotStart"))?.join() }

pub fn on() -> bool {
    if !STORE { return reg_has(RUN_KEY, NAME) }
    ask(|| task()?.State()).is_some_and(|s| s == StartupTaskState::Enabled || s == StartupTaskState::EnabledByPolicy)
}

pub fn set(on: bool) {
    if STORE {
        // Refused when the user turned it off in the settings of Windows: only they can turn it on again, there.
        ask(move || { let t = task()?; if on { t.RequestEnableAsync()?.join()?; } else { t.Disable()?; } Ok(()) });
    } else if on {
        let _ = reg_text(RUN_KEY, NAME, &format!("\"{}\" --hidden", exe().display()));
    } else { reg_forget(RUN_KEY, NAME) }
}

/// The Store’s copy gets no --hidden: Windows says why it opens it.
pub fn opened_by_windows() -> bool {
    STORE && AppInstance::GetActivatedEventArgs().and_then(|a| a.Kind()).is_ok_and(|k| k == ActivationKind::StartupTask)
}
