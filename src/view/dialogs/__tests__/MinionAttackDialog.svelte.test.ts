import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import MinionAttackDialog from '../MinionAttackDialog.svelte';

const hover = vi.hoisted(() => ({ tokenHoverIn: vi.fn(), tokenHoverOut: vi.fn() }));
vi.mock('#utils/tokens/tokenHoverHighlight.ts', () => hover);
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

function setup() {
	const tokens = ['a', 'b', 'enemy', 'other'].map((id) => ({
		id,
		name: id,
		actor: {},
		isVisible: true,
		document: { texture: { src: '' } },
	}));
	const targets = new Set([tokens[2]]);
	const listeners = new Map<string, (token: (typeof tokens)[number], hover: boolean) => void>();
	vi.stubGlobal('Hooks', {
		on: (key: string, fn: () => void) => {
			listeners.set(key, fn);
			return 1;
		},
		off: (key: string) => listeners.delete(key),
	});
	vi.stubGlobal('canvas', {
		tokens: {
			controlled: [tokens[3]],
			get: (id: string) => tokens.find((token) => token.id === id),
		},
	});
	vi.stubGlobal('game', {
		user: { targets },
		i18n: {
			localize: (key: string) => key,
			format: (key: string, data: object) => key + JSON.stringify(data),
		},
	});
	const submit = vi.fn();
	const result = render(MinionAttackDialog, {
		dialog: { submit, close: vi.fn() },
		restriction: () => '',
		command: {
			grouped: true,
			name: 'Wolf',
			identifier: 'pack',
			sourceId: 'spell',
			img: '',
			attack: 'Bite',
			walk: 5,
			reach: 2,
			formula: '1d8',
			cost: 0,
			limit: null,
			turnKey: 'pack',
			ownTurn: false,
			sacrificeLabel: 'Final bite',
			summonOnMaxUuid: 'Item.pack',
			members: ['a', 'b'].map((tokenId) => ({ tokenId, castId: 'cast', itemId: 'bite' })),
		},
	});
	const rows = Array.from(result.container.querySelectorAll<HTMLElement>('[data-attacker]'));
	return { ...result, submit, rows, tokens, listeners, targets };
}

it('links the roster and scene by token id, ignoring unrelated tokens and stale hover exits', async () => {
	const { rows, tokens, listeners, unmount } = setup();
	await fireEvent.pointerEnter(rows[0]);
	expect(hover.tokenHoverIn).toHaveBeenCalledWith(tokens[0]);
	const sceneHover = listeners.get('hoverToken')!;
	sceneHover(tokens[1], true);
	await fireEvent.pointerLeave(rows[0]);
	sceneHover(tokens[2], true);
	await tick();
	expect(rows[1].classList.contains('located')).toBe(true);
	expect(rows[0].classList.contains('located')).toBe(false);
	sceneHover(tokens[1], false);
	await tick();
	expect(rows[1].classList.contains('located')).toBe(false);
	await unmount();
	expect(listeners.size).toBe(0);
});
it('uses live selection for the group, can override one target, and confirms only included sacrifices', async () => {
	const { getByRole, rows, submit, targets, tokens } = setup();
	await fireEvent.click(getByRole('button', { name: /useSelected/ }));
	targets.add(tokens[3]);
	await fireEvent.click(rows[1].querySelector('.aim')!);
	await fireEvent.click(getByRole('button', { name: 'enemy' }));
	const rush = rows[0].querySelector('input[aria-label*="sacrificeFor"]')!;
	await fireEvent.click(rush);
	await fireEvent.click(getByRole('button', { name: /rollAttacks/ }));
	expect(submit).not.toHaveBeenCalled();
	await fireEvent.click(getByRole('button', { name: /confirmAttack/ }));
	expect(submit).toHaveBeenCalledWith({
		assignments: [
			{ tokenId: 'a', targetId: 'other', sacrifice: true },
			{ tokenId: 'b', targetId: 'enemy', sacrifice: false },
		],
	});
});
it('keeps targetless attacks available with an on-maximum grant and clears an excluded sacrifice', async () => {
	const { getByRole, rows, submit } = setup();
	await fireEvent.click(rows[1].querySelector('input[aria-label*="sacrificeFor"]')!);
	const include = rows[1].querySelector('input')!;
	await fireEvent.click(include);
	await fireEvent.click(include);
	await fireEvent.click(getByRole('button', { name: /rollAttacks/ }));
	expect(submit).toHaveBeenCalledWith({
		assignments: ['a', 'b'].map((tokenId) => ({ tokenId, targetId: '', sacrifice: false })),
	});
});
