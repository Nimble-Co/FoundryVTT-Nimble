import type { FilterMenuProps } from '#types/components/actorSheets/FilterMenu.d.ts';
import { moveGridFocus } from './gridKeys.ts';
import { listenForMenuClose } from './listenForMenuClose.ts';

/** Opens and closes the menu, and moves the focus in it. Call it while the component starts. */
export function filterMenuControls(
	props: () => FilterMenuProps,
	root: () => HTMLElement | undefined,
	menu: () => HTMLElement | undefined,
) {
	let open = $state(false);

	const close = () => {
		open = false;
	};
	const closeToButton = () => {
		// The button that opens the menu is the first one in the root, as in listenForMenuClose().
		root()?.querySelector('button')?.focus();
		close();
	};

	$effect(() => {
		// On opening, and again when the focused option goes, for example Spells when combat ends.
		void props().options;
		const element = menu();
		if (!element || element.contains(element.ownerDocument.activeElement)) return;
		element.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
	});

	$effect(() => {
		if (open) return listenForMenuClose(root(), close);
	});

	return {
		get open() {
			return open;
		},
		toggle() {
			open = !open;
		},
		choose(next: string) {
			closeToButton();
			if (next !== props().value) props().onchange(next);
		},
		onfocusout(event: FocusEvent) {
			if (event.relatedTarget && !root()?.contains(event.relatedTarget as Node)) close();
		},
		onkeydown(event: KeyboardEvent) {
			if (!open) return;
			if (event.key !== 'Tab' || !event.shiftKey) return moveGridFocus(menu(), event);
			event.preventDefault();
			closeToButton();
		},
	};
}
