import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { standInCreature, standInOwl } from '../../../../tests/fixtures/actorTransformation.js';
import { currentActorTransform } from '../currentActorTransform.js';
import { startActorTransformation } from '../startActorTransformation.js';

interface Window {
	data: { title: string; data: { creature?: object } };
	answer(choice: object | null): void;
	closed: boolean;
}

const windows: Window[] = [];
const warn = vi.fn();

async function load() {
	vi.resetModules();
	vi.doMock('#documents/dialogs/ChoiceDialog.svelte.js', () => ({
		default: class implements Window {
			closed = false;
			answer!: Window['answer'];
			promise = new Promise((resolve) => {
				this.answer = resolve;
			});
			constructor(
				_actor: object,
				readonly data: Window['data'],
			) {
				windows.push(this);
			}
			async render() {}
			async close() {
				this.closed = true;
				this.answer(null);
			}
		},
	}));
	vi.doMock('../../../view/dialogs/ActorTransformDialog.svelte', () => ({ default: {} }));
	const { openActorTransformWindow } = await import('../openActorTransformWindow.js');
	return openActorTransformWindow as unknown as (
		actor: object,
		creature?: object | null,
	) => Promise<void>;
}

beforeEach(() => {
	windows.length = 0;
	warn.mockReset();
	vi.stubGlobal('ui', { notifications: { warn } });
});

afterEach(() => {
	vi.doUnmock('#documents/dialogs/ChoiceDialog.svelte.js');
	vi.doUnmock('../../../view/dialogs/ActorTransformDialog.svelte');
	vi.unstubAllGlobals();
});

describe('open the Transform window', () => {
	it('turns the actor into the creature that the user chose', async () => {
		const open = await load();
		const tessa = standInCreature();
		const owl = standInOwl();

		const done = open(tessa, owl);
		await vi.waitFor(() => expect(windows).toHaveLength(1));
		expect(windows[0].data).toMatchObject({ title: 'Transform Tessa', data: { creature: owl } });
		windows[0].answer({ creature: owl, look: { name: 'both' } });
		await done;

		expect(tessa.look()).toEqual({ name: 'Tessa (Owl)', img: 'portraits/owl.webp' });
	});

	it('changes nothing when the window is closed', async () => {
		const open = await load();
		const tessa = standInCreature();

		const done = open(tessa);
		await vi.waitFor(() => expect(windows).toHaveLength(1));
		windows[0].answer(null);
		await done;

		expect(tessa.effects).toEqual([]);
	});

	it('does not open for a creature that cannot be found, and gives the reason', async () => {
		const open = await load();

		await open(standInCreature(), null);

		expect(windows).toEqual([]);
		expect(warn).toHaveBeenCalledExactlyOnceWith('The creature cannot be found.');
	});

	it('does not open for a transformed actor, and gives the reason', async () => {
		const open = await load();
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: standInOwl() });

		await open(tessa, standInOwl({ name: 'Bat' }));

		expect(windows).toEqual([]);
		expect(warn).toHaveBeenCalledExactlyOnceWith(
			'Tessa is already transformed. End that transformation first.',
		);
		expect(currentActorTransform(tessa)?.name).toBe('Owl');
	});

	it('does not open with the Party Inventory as the creature', async () => {
		const open = await load();

		await open(standInCreature(), standInCreature({ type: 'partyInventory' }));

		expect(windows).toEqual([]);
		expect(warn).toHaveBeenCalledExactlyOnceWith('The Party Inventory is not a creature.');
	});

	it('gives the reason when the actor was transformed while the window was open', async () => {
		const open = await load();
		const tessa = standInCreature();
		const done = open(tessa);
		await vi.waitFor(() => expect(windows).toHaveLength(1));

		await startActorTransformation(tessa, { creature: standInOwl() });
		windows[0].answer({ creature: standInOwl({ name: 'Bat' }) });
		await done;

		expect(warn).toHaveBeenCalledOnce();
		expect(currentActorTransform(tessa)?.name).toBe('Owl');
	});

	it('has one window for each actor: a new one closes the one before', async () => {
		const open = await load();
		const tessa = standInCreature();
		const worg = standInCreature({ name: 'Worg', type: 'npc' });

		void open(tessa);
		void open(worg);
		await vi.waitFor(() => expect(windows).toHaveLength(2));
		void open(tessa, standInOwl());
		await vi.waitFor(() => expect(windows).toHaveLength(3));

		expect(windows.map(({ closed }) => closed)).toEqual([true, false, false]);
	});
});
