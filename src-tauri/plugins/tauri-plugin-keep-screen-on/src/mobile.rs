use tauri::{
  AppHandle, Runtime,
  plugin::{PluginApi, PluginHandle},
};

use crate::Result;

const PLUGIN_IDENTIFIER: &str = "com.hatmp.plugins.keepscreenon";

pub struct KeepScreenOn<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> KeepScreenOn<R> {
  pub fn acquire(&self) -> Result<()> {
    self.0.run_mobile_plugin("acquire", ()).map_err(Into::into)
  }

  pub fn release(&self) -> Result<()> {
    self.0.run_mobile_plugin("release", ()).map_err(Into::into)
  }
}

pub fn init<R: Runtime, C: serde::de::DeserializeOwned>(
  _app: &AppHandle<R>,
  api: PluginApi<R, C>,
) -> Result<KeepScreenOn<R>> {
  let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "KeepScreenOnPlugin")?;
  Ok(KeepScreenOn(handle))
}
