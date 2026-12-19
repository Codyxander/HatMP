mod asset_sync;
mod tls;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  // The guard is created here (not inside .setup()) so it lives for the whole
  // app lifetime instead of being dropped right after setup runs.
  let mut sentry_options = sentry::ClientOptions::default();
  sentry_options.release = sentry::release_name!();
  sentry_options.auto_session_tracking = true;
  // The default transport panics on Android (platform verifier), see tls.rs.
  #[cfg(target_os = "android")]
  {
    sentry_options.transport = Some(std::sync::Arc::new(tls::SentryTransportFactory));
  }

  let sentry_client = sentry::init((
    option_env!("SENTRY_DSN").unwrap_or(""),
    sentry_options,
  ));

  let mut builder = tauri::Builder::default();

  // Must be registered before any other plugin (Tauri requirement).
  #[cfg(not(target_os = "android"))]
  {
    builder = builder.plugin(tauri_plugin_single_instance::init(|_app, _args, _cwd| {}));
  }

  builder = builder
    .plugin(tauri_plugin_sentry::init_with_no_injection(&sentry_client))
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_http::init())
    .plugin(tauri_plugin_keep_screen_on::init())
    .plugin(tauri_plugin_notification::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_os::init())
    .plugin(tauri_plugin_process::init())
    .plugin(tauri_plugin_store::Builder::new().build());

  #[cfg(not(target_os = "android"))]
  {
    builder = builder
      .plugin(tauri_plugin_window_state::Builder::new().build());
  }

  builder = builder.invoke_handler(tauri::generate_handler![
    asset_sync::available_disk_space,
    asset_sync::download_and_extract_pack
  ]);

  builder
    .setup(|app| {
      // Register the log plugin in all builds so JS-side logInfo/logError/etc.
      // are always available. Debug keeps Info verbosity; release uses Warn to
      // limit log volume on end-user devices.
      let log_level = if cfg!(debug_assertions) {
        log::LevelFilter::Info
      } else {
        log::LevelFilter::Warn
      };
      app.handle().plugin(
        tauri_plugin_log::Builder::default()
          .level(log_level)
          .build(),
      )?;
      #[cfg(desktop)]
      app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
