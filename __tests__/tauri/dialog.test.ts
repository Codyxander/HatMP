// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import $ from 'jquery';
import { isTauri } from '@tauri-apps/api/core';
import { ask, confirm, message, open, save } from '@tauri-apps/plugin-dialog';
import {
  DialogError,
  dialogAsk,
  dialogConfirm,
  dialogMessage,
  dialogOpen,
  dialogSave,
} from '../../src/tauri/dialog.ts';

interface DialogConfig {
  title: string;
  buttons: Record<string, () => void>;
  close: () => void;
}

const failure = new Error('dialog failed');
const dialogCalls = vi.fn();

/** Makes the mocked jQuery UI `.dialog()` record its calls, and returns the config it was opened with. */
function arrangeJQuery(): () => DialogConfig {
  vi.mocked($).mockImplementation((() => ({ dialog: dialogCalls })) as unknown as typeof $);
  return () => {
    const config = dialogCalls.mock.calls.map(([arg]) => arg as unknown).find((arg) => typeof arg === 'object');
    if (!config) throw new Error('No dialog was opened');
    return config as DialogConfig;
  };
}

beforeEach(() => {
  dialogCalls.mockReset();
  document.body.replaceChildren();
});

describe('@tauri/dialog file pickers', () => {
  it('opens and saves through the plugin', async () => {
    vi.mocked(open).mockResolvedValue('/a.save');
    vi.mocked(save).mockResolvedValue('/b.save');
    await expect(dialogOpen({ multiple: false })).resolves.toBe('/a.save');
    await expect(dialogSave({ title: 'T' })).resolves.toBe('/b.save');
    expect(open).toHaveBeenCalledWith({ multiple: false });
    expect(save).toHaveBeenCalledWith({ title: 'T' });
  });

  it('wraps failures in a DialogError', async () => {
    vi.mocked(open).mockRejectedValue(failure);
    vi.mocked(save).mockRejectedValue(failure);
    await expect(dialogOpen()).rejects.toMatchObject({ name: 'DialogError', cause: failure });
    await expect(dialogSave()).rejects.toBeInstanceOf(DialogError);
  });
});

describe('@tauri/dialog inside Tauri', () => {
  beforeEach(() => {
    vi.mocked(isTauri).mockReturnValue(true);
  });

  it('delegates message, ask and confirm to the plugin', async () => {
    vi.mocked(message).mockResolvedValue('Ok');
    vi.mocked(ask).mockResolvedValue(true);
    vi.mocked(confirm).mockResolvedValue(false);
    await dialogMessage('hi', { title: 'T' });
    await expect(dialogAsk('q')).resolves.toBe(true);
    await expect(dialogConfirm('q')).resolves.toBe(false);
    expect(message).toHaveBeenCalledWith('hi', { title: 'T' });
  });

  it('wraps plugin failures in a DialogError', async () => {
    vi.mocked(message).mockRejectedValue(failure);
    vi.mocked(ask).mockRejectedValue(failure);
    vi.mocked(confirm).mockRejectedValue(failure);
    await expect(dialogMessage('x')).rejects.toBeInstanceOf(DialogError);
    await expect(dialogAsk('x')).rejects.toBeInstanceOf(DialogError);
    await expect(dialogConfirm('x')).rejects.toMatchObject({ cause: failure });
  });
});

describe('@tauri/dialog in the browser (jQuery UI fallback)', () => {
  it('shows the message text and resolves when OK is pressed', async () => {
    const config = arrangeJQuery();
    const pending = dialogMessage('Saved!', { title: 'Info' });
    expect(document.body.textContent).toBe('Saved!');
    expect(config().title).toBe('Info');
    expect(Object.keys(config().buttons)).toEqual(['OK']);
    config().buttons['OK']?.();
    await expect(pending).resolves.toBeUndefined();
    expect(document.body.textContent).toBe('');
    expect(dialogCalls).toHaveBeenCalledWith('destroy');
  });

  it.each([
    { name: 'dialogAsk', run: dialogAsk, labels: ['Yes', 'No'] },
    { name: 'dialogConfirm', run: dialogConfirm, labels: ['OK', 'Cancel'] },
  ])('$name resolves true for the first button and false for the second', async ({ run, labels }) => {
    const config = arrangeJQuery();
    const accepted = run('q');
    expect(Object.keys(config().buttons)).toEqual(labels);
    config().buttons[labels[0] ?? '']?.();
    await expect(accepted).resolves.toBe(true);

    dialogCalls.mockReset();
    const refused = run('q');
    config().buttons[labels[1] ?? '']?.();
    await expect(refused).resolves.toBe(false);
  });

  it('treats closing the window as the last button (No / Cancel)', async () => {
    const config = arrangeJQuery();
    const pending = dialogAsk('q');
    config().close();
    await expect(pending).resolves.toBe(false);
  });

  it('has an empty title when none is given', () => {
    const config = arrangeJQuery();
    void dialogMessage('x');
    expect(config().title).toBe('');
  });

  it('wraps a jQuery UI failure in a DialogError', async () => {
    vi.mocked($).mockImplementation((() => {
      throw failure;
    }) as unknown as typeof $);
    await expect(dialogMessage('x')).rejects.toMatchObject({ name: 'DialogError', cause: failure });
    await expect(dialogAsk('x')).rejects.toBeInstanceOf(DialogError);
    await expect(dialogConfirm('x')).rejects.toBeInstanceOf(DialogError);
  });
});
