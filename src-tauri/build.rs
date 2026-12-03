// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

fn main() {
  // Bakes SENTRY_DSN and R2_PUBLIC_BASE_URL into the binary at compile time so
  // they're available in production builds too, where ".env.local" isn't
  // shipped alongside the installed app. Only these two keys are forwarded —
  // never the whole file, since ".env.local" also holds R2 credentials that
  // must not end up embedded in the compiled binary.
  //
  // R2_PUBLIC_BASE_URL is not secret (it's the public bucket's base URL) but
  // is still only forwarded explicitly, by the same allowlist mechanism, so
  // that adding a new baked-in value always stays a deliberate opt-in here
  // rather than a side effect of some future blanket env forwarding.
  //
  // Two sources are supported, in this order of precedence:
  // 1. A real process environment variable (how CI/release pipelines inject
  //    secrets — there is no checked-out ".env.local" there).
  // 2. "../.env.local" (the local developer workflow).
  // `dotenvy::from_filename` never overrides an already-set process variable,
  // so simply loading the file first and reading `std::env::var` afterwards
  // gives exactly that precedence, and works when the file is absent.
  println!("cargo:rerun-if-changed=../.env.local");
  println!("cargo:rerun-if-env-changed=SENTRY_DSN");
  println!("cargo:rerun-if-env-changed=R2_PUBLIC_BASE_URL");

  let _ = dotenvy::from_filename("../.env.local");

  if let Ok(dsn) = std::env::var("SENTRY_DSN") {
    println!("cargo:rustc-env=SENTRY_DSN={dsn}");
  }

  // `download_and_extract_pack` fails closed when R2_PUBLIC_BASE_URL is not
  // baked in: every pack URL is rejected, so asset sync can never succeed.
  // That is the right security default, but a silent one — warn loudly here so
  // a misconfigured build is caught at compile time rather than showing up as
  // a bogus "check your connection" error at runtime. It must resolve to the
  // same origin as the frontend's VITE_ASSETS_BASE_URL (see .env.example).
  match std::env::var("R2_PUBLIC_BASE_URL") {
    Ok(base_url) if !base_url.is_empty() => {
      println!("cargo:rustc-env=R2_PUBLIC_BASE_URL={base_url}");
    }
    _ => {
      println!(
        "cargo:warning=R2_PUBLIC_BASE_URL is not set (neither in the environment nor in ../.env.local). \
        download_and_extract_pack fails closed without it, so every R2 asset pack download will be \
        rejected in this build. See .env.example."
      );
    }
  }

  tauri_build::build()
}
