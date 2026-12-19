use tauri::{AppHandle, Runtime, plugin::PluginApi};

use crate::Result;

/// Desktop has no native lock: the web Screen Wake Lock API used by the
/// frontend covers it, so both commands are no-ops.
pub struct KeepScreenOn<R: Runtime>(#[allow(dead_code)] AppHandle<R>);

impl<R: Runtime> KeepScreenOn<R> {
  pub fn acquire(&self) -> Result<()> {
    Ok(())
  }

  pub fn release(&self) -> Result<()> {
    Ok(())
  }
}

pub fn init<R: Runtime, C: serde::de::DeserializeOwned>(
  app: &AppHandle<R>,
  _api: PluginApi<R, C>,
) -> Result<KeepScreenOn<R>> {
  Ok(KeepScreenOn(app.clone()))
}
