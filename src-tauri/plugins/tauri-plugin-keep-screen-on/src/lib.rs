use tauri::{
  Manager, Runtime,
  plugin::{Builder, TauriPlugin},
};

mod commands;
mod error;

#[cfg(not(target_os = "android"))]
mod desktop;
#[cfg(target_os = "android")]
mod mobile;

pub use error::{Error, Result};

#[cfg(not(target_os = "android"))]
use desktop::KeepScreenOn;
#[cfg(target_os = "android")]
use mobile::KeepScreenOn;

/// Extensions to [`tauri::App`], [`tauri::AppHandle`] and [`tauri::Window`] to access the
/// keep-screen-on APIs.
pub trait KeepScreenOnExt<R: Runtime> {
  fn keep_screen_on(&self) -> &KeepScreenOn<R>;
}

impl<R: Runtime, T: Manager<R>> KeepScreenOnExt<R> for T {
  fn keep_screen_on(&self) -> &KeepScreenOn<R> {
    self.state::<KeepScreenOn<R>>().inner()
  }
}

/// Initializes the plugin.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
  Builder::new("keep-screen-on")
    .invoke_handler(tauri::generate_handler![commands::acquire, commands::release])
    .setup(|app, api| {
      #[cfg(target_os = "android")]
      let keep_screen_on = mobile::init(app, api)?;
      #[cfg(not(target_os = "android"))]
      let keep_screen_on = desktop::init(app, api)?;
      app.manage(keep_screen_on);
      Ok(())
    })
    .build()
}
