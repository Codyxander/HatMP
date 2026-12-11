import { afterEach, describe, expect, it, vi } from 'vitest';

/** @param {{tauri: boolean, mode?: string, browserDsn?: string, integrationsFactory?: boolean}} options */
async function loadInstrument({
  tauri,
  mode = 'development',
  browserDsn = 'https://browser.example/1',
  integrationsFactory = true,
}) {
  vi.resetModules();
  vi.stubEnv('MODE', mode);
  vi.stubEnv('VITE_APP_VERSION', '1.2.3');
  vi.stubEnv('VITE_SENTRY_DSN', browserDsn);

  const defaultIntegrations = vi.fn(/** @param {unknown[]} integrations */ (integrations) => [...integrations, 'tauri-default']);
  const defaultOptions = {
    dsn: 'https://tauri.example/1',
    integrations: integrationsFactory ? defaultIntegrations : ['configured-integration'],
    transport: 'default-transport',
    beforeBreadcrumb: 'default-breadcrumb',
  };
  const sentry = {
    init: vi.fn(),
    logger: { info: vi.fn() },
    browserTracingIntegration: vi.fn(() => 'browser-tracing'),
    feedbackIntegration: vi.fn((options) => ({ kind: 'feedback', options })),
    consoleLoggingIntegration: vi.fn((options) => ({ kind: 'console', options })),
  };
  const makeRendererTransport = vi.fn(() => 'renderer-transport');
  const sendBreadcrumbToRust = vi.fn();

  vi.doMock('@tauri-apps/api/core', () => ({ isTauri: vi.fn(() => tauri) }));
  vi.doMock('@sentry/browser', () => sentry);
  vi.doMock('tauri-plugin-sentry-api', () => ({
    defaultOptions,
    makeRendererTransport,
    sendBreadcrumbToRust,
  }));

  const module = await import('../../src/instrument.js');
  return { module, sentry, defaultOptions, defaultIntegrations, makeRendererTransport, sendBreadcrumbToRust };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Sentry instrumentation', () => {
  it('initializes browser reporting with the browser DSN and development tracing', async () => {
    const { module, sentry, defaultOptions, makeRendererTransport, sendBreadcrumbToRust } = await loadInstrument({ tauri: false });
    const options = /** @type {any} */ (sentry.init.mock.calls[0]?.[0]);

    expect(module.logger).toBe(sentry.logger);
    expect(options).toMatchObject({
      environment: 'development',
      release: '1.2.3',
      dsn: 'https://browser.example/1',
      tracesSampleRate: 1,
      transport: undefined,
      beforeBreadcrumb: undefined,
    });
    expect(options.dsn).not.toBe(defaultOptions.dsn);
    expect(makeRendererTransport).not.toHaveBeenCalled();
    expect(sendBreadcrumbToRust).not.toHaveBeenCalled();
  });

  it('uses the Tauri transport and production sampling rate', async () => {
    const { sentry, makeRendererTransport, sendBreadcrumbToRust } = await loadInstrument({ tauri: true, mode: 'production' });
    const options = /** @type {any} */ (sentry.init.mock.calls[0]?.[0]);

    expect(options.dsn).toBe('https://tauri.example/1');
    expect(options.transport).toBe(makeRendererTransport);
    expect(options.beforeBreadcrumb).toBe(sendBreadcrumbToRust);
    expect(options.tracesSampleRate).toBe(0.2);
  });

  it('adds tracing, feedback, and console integrations to default integrations', async () => {
    const { sentry, defaultIntegrations } = await loadInstrument({ tauri: false });
    const options = /** @type {any} */ (sentry.init.mock.calls[0]?.[0]);
    const inputIntegrations = ['existing-integration'];
    const result = options.integrations(inputIntegrations);

    expect(defaultIntegrations).toHaveBeenCalledWith(inputIntegrations);
    expect(result).toHaveLength(5);
    expect(result).toEqual([
      'existing-integration',
      'tauri-default',
      'browser-tracing',
      {
        kind: 'feedback',
        options: { colorScheme: 'dark', enableScreenshot: false, isNameRequired: true, isEmailRequired: true },
      },
      { kind: 'console', options: { levels: ['log', 'error', 'warn'] } },
    ]);
  });

  it('keeps browser reporting disabled when the browser DSN is empty', async () => {
    const { sentry } = await loadInstrument({ tauri: false, browserDsn: '' });
    const options = /** @type {any} */ (sentry.init.mock.calls[0]?.[0]);

    expect(options.dsn).toBe('');
  });

  it('uses the supplied integrations when default integrations are not a factory', async () => {
    const { sentry } = await loadInstrument({ tauri: false, integrationsFactory: false });
    const options = /** @type {any} */ (sentry.init.mock.calls[0]?.[0]);

    expect(options.integrations(['existing-integration'])).toEqual([
      'existing-integration',
      'browser-tracing',
      {
        kind: 'feedback',
        options: { colorScheme: 'dark', enableScreenshot: false, isNameRequired: true, isEmailRequired: true },
      },
      { kind: 'console', options: { levels: ['log', 'error', 'warn'] } },
    ]);
  });
});
