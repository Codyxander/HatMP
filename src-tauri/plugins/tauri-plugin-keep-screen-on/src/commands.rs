use tauri::{AppHandle, Runtime, command};

use crate::{KeepScreenOnExt, Result};

#[command]
pub(crate) fn acquire<R: Runtime>(app: AppHandle<R>) -> Result<()> {
  app.keep_screen_on().acquire()
}

#[command]
pub(crate) fn release<R: Runtime>(app: AppHandle<R>) -> Result<()> {
  app.keep_screen_on().release()
}
