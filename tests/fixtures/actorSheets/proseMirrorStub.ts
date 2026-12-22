/**
 * Core's `prose-mirror` element, reduced to how it saves: it sends a `change` event when it loses `open`, or when
 * it leaves the page open. In the second case the event does not reach the sheet.
 */
class ProseMirrorStub extends HTMLElement {
	static observedAttributes = ['open'];

	attributeChangedCallback(_name: string, _old: string | null, value: string | null): void {
		if (value === null) this.#save();
	}

	disconnectedCallback(): void {
		if (this.hasAttribute('open')) this.#save();
	}

	#save(): void {
		this.dispatchEvent(new Event('change', { bubbles: true }));
	}
}

/** Defines the element. Call it before the sheet renders. */
export function stubProseMirror(): void {
	if (!customElements.get('prose-mirror')) customElements.define('prose-mirror', ProseMirrorStub);
}

/**
 * Opens the editor on the page, as its pen button does. The list it returns collects the names of the fields whose
 * save reaches `main`, which stands in for the sheet form.
 */
export function openEditor(): string[] {
	const saved: string[] = [];
	const editor = document.querySelector('prose-mirror');
	const sheet = editor?.closest('main');
	if (!editor || !sheet) throw new Error('No editor in a sheet on the page');
	editor.setAttribute('open', '');
	sheet.addEventListener('change', (event) => {
		saved.push((event.target as HTMLElement).getAttribute('name') ?? '');
	});
	return saved;
}
