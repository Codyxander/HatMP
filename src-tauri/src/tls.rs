// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander (avuillet93TheFrenchy)

//! TLS trust anchors for the HTTP clients of the Rust side.
//!
//! reqwest 0.13 verifies certificates through `rustls-platform-verifier`. On Android that crate
//! calls into the JVM and panics ("Expect rustls-platform-verifier to be initialized") unless the
//! app both ships its Kotlin component and initializes it over JNI, which this app does not do.
//! Every request then kills its task: the asset pack downloads never start and the Sentry
//! transport thread dies. On Android the clients below trust the bundled Mozilla roots instead,
//! which never touches the verifier. Other platforms keep the operating system's trust store.

use std::sync::Arc;

use reqwest::{Certificate, Client, ClientBuilder};
use sentry::transports::ReqwestHttpTransportOptions;
use sentry::{Transport, TransportFactory, TransportOptions};

/// The bundled Mozilla root certificates, as reqwest certificates.
fn bundled_roots() -> Result<Vec<Certificate>, String> {
  webpki_root_certs::TLS_SERVER_ROOT_CERTS
    .iter()
    .map(|der| Certificate::from_der(der.as_ref()).map_err(|e| e.to_string()))
    .collect()
}

/// On Android, restricts `builder` to the bundled roots (see the module documentation);
/// elsewhere returns it unchanged.
pub fn with_tls_roots(builder: ClientBuilder) -> Result<ClientBuilder, String> {
  if cfg!(target_os = "android") {
    Ok(builder.tls_certs_only(bundled_roots()?))
  } else {
    Ok(builder)
  }
}

/// Sentry transport factory that sends its events through a client built by [`with_tls_roots`].
/// Only installed on Android; compiled everywhere so that it is type-checked on desktop too.
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub struct SentryTransportFactory;

impl TransportFactory for SentryTransportFactory {
  fn create_transport_with_options(&self, options: TransportOptions) -> Arc<dyn Transport> {
    let client = with_tls_roots(Client::builder())
      .and_then(|builder| builder.build().map_err(|e| e.to_string()));
    match client {
      Ok(client) => Arc::new(
        ReqwestHttpTransportOptions::from(options)
          .with_client(client)
          .build(),
      ),
      // No usable client: fall back to the SDK's own transport rather than lose reports.
      Err(_) => Arc::new(ReqwestHttpTransportOptions::from(options).build()),
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn bundled_roots_are_all_valid_certificates() {
    let roots = bundled_roots().unwrap();
    assert!(roots.len() > 100, "got {} roots", roots.len());
  }

  #[test]
  fn a_client_restricted_to_the_bundled_roots_builds_without_the_platform_verifier() {
    // On a platform that needs the JNI initialization, building would panic here.
    let builder = Client::builder().tls_certs_only(bundled_roots().unwrap());
    assert!(builder.build().is_ok());
  }

  #[test]
  fn with_tls_roots_builds_a_client_on_every_platform() {
    let builder = with_tls_roots(Client::builder()).unwrap();
    assert!(builder.build().is_ok());
  }
}
