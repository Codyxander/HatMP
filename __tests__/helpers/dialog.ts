/**
 * Minimal <dialog> polyfill for jsdom 31, which ships the HTMLDialogElement
 * interface but none of its show/showModal/close methods. Mirrors the spec
 * behaviour the tests rely on:
 * - showModal(): throws InvalidStateError when already open, else sets `open`
 *   and makes the dialog the non-dismissable modal.
 * - close(): only acts when open, drops `open`, then fires a `close` event.
 */
export function installDialogPolyfill(): void {
	const proto = window.HTMLDialogElement.prototype as unknown as Record<string, unknown>;
	if (typeof proto.showModal === 'function') return; // a future jsdom may implement it

	proto.show = function show(this: HTMLDialogElement): void {
		if (this.hasAttribute('open')) return;
		this.setAttribute('open', '');
	};

	proto.showModal = function showModal(this: HTMLDialogElement): void {
		if (this.hasAttribute('open')) {
			throw new DOMException('The element already has an `open` attribute.', 'InvalidStateError');
		}
		this.setAttribute('open', '');
	};

	proto.close = function close(this: HTMLDialogElement, returnValue?: string): void {
		if (!this.hasAttribute('open')) return;
		if (returnValue !== undefined) this.returnValue = returnValue;
		this.removeAttribute('open');
		this.dispatchEvent(new Event('close'));
	};
}
