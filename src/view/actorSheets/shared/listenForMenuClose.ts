/**
 * Calls `close` on a pointer down outside `root`, and on Escape, which also gives the focus back to the menu button.
 * `root` holds the menu button first, then the menu. The listeners are on its own document, because a detached sheet
 * is in another window. Returns the function that removes them, so an `$effect` can return it while the menu is open.
 */
export function listenForMenuClose(root: HTMLElement | undefined, close: () => void) {
	if (!root) return;
	const sheetDocument = root.ownerDocument;
	const onPointerDown = (event: PointerEvent) => {
		if (!root.contains(event.target as Node)) close();
	};
	const onKey = (event: KeyboardEvent) => {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		// Foundry listens on the window and would close the sheet too.
		event.stopPropagation();
		root.querySelector('button')?.focus();
		close();
	};
	sheetDocument.addEventListener('pointerdown', onPointerDown, true);
	sheetDocument.addEventListener('keydown', onKey);
	return () => {
		sheetDocument.removeEventListener('pointerdown', onPointerDown, true);
		sheetDocument.removeEventListener('keydown', onKey);
	};
}
