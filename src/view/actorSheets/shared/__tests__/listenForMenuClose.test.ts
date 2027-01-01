import { afterEach, describe, expect, it, vi } from 'vitest';
import { listenForMenuClose } from '../listenForMenuClose.ts';

function menuIn(sheetDocument: Document) {
	sheetDocument.body.innerHTML =
		'<div id="root"><button>Show</button><div role="menu"><button>All</button></div></div><p>Outside</p>';
	const root = sheetDocument.querySelector<HTMLElement>('#root')!;
	const close = vi.fn();
	const stop = listenForMenuClose(root, close);
	const send = (target: Node, event: Event) => target.dispatchEvent(event);
	return {
		close,
		stop,
		button: root.querySelector('button')!,
		option: root.querySelector<HTMLElement>('[role="menu"] button')!,
		outside: sheetDocument.querySelector('p')!,
		pointerDown: (target: Node) => send(target, new Event('pointerdown', { bubbles: true })),
		press: (target: Node, key: string) => {
			const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
			send(target, event);
			return event;
		},
	};
}

/** The document of a detached window. */
function detachedDocument(): Document {
	const frame = document.createElement('iframe');
	document.body.append(frame);
	return frame.contentDocument!;
}

describe('listenForMenuClose', () => {
	const cleanups: (() => void)[] = [];
	afterEach(() => {
		for (const cleanup of cleanups.splice(0)) cleanup();
		document.body.innerHTML = '';
	});

	it.each([
		['the main window', () => document],
		['a detached window', detachedDocument],
	])('closes on a pointer down outside and on Escape in %s', (_name, documentOf) => {
		const sheetDocument = documentOf();
		const menu = menuIn(sheetDocument);
		cleanups.push(() => menu.stop?.());

		menu.pointerDown(menu.option);
		menu.pointerDown(menu.button);
		expect(menu.close).not.toHaveBeenCalled();

		menu.pointerDown(menu.outside);
		expect(menu.close).toHaveBeenCalledTimes(1);

		const heardByFoundry = vi.fn();
		const sheetWindow = sheetDocument.defaultView!;
		sheetWindow.addEventListener('keydown', heardByFoundry);
		cleanups.push(() => sheetWindow.removeEventListener('keydown', heardByFoundry));
		menu.option.focus();
		expect(menu.press(menu.option, 'Escape').defaultPrevented).toBe(true);
		expect(menu.close).toHaveBeenCalledTimes(2);
		expect(sheetDocument.activeElement).toBe(menu.button);
		expect(heardByFoundry).not.toHaveBeenCalled();
	});

	it('ignores other keys, and stops when its cleanup runs', () => {
		const menu = menuIn(document);

		menu.press(menu.option, 'ArrowDown');
		menu.stop?.();
		menu.pointerDown(menu.outside);
		menu.press(menu.option, 'Escape');

		expect(menu.close).not.toHaveBeenCalled();
	});
});
