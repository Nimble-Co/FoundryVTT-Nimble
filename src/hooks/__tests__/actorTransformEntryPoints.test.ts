import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { standInCreature, standInOwl } from '../../../tests/fixtures/actorTransformation.js';
import { CoreHooks } from '../../../tests/fixtures/coreHooks.js';
import { currentActorTransform } from '../../utils/actorTransformation/currentActorTransform.js';
import { startActorTransformation } from '../../utils/actorTransformation/startActorTransformation.js';

const { openActorTransformWindow } = vi.hoisted(() => ({ openActorTransformWindow: vi.fn() }));

interface Control {
	label: string;
	icon: string;
	onClick: () => void;
}

async function registered(): Promise<CoreHooks> {
	vi.resetModules();
	vi.doMock('../../utils/actorTransformation/openActorTransformWindow.js', () => ({
		openActorTransformWindow,
	}));
	const hooks = new CoreHooks();
	vi.stubGlobal('Hooks', hooks);
	const { registerActorTransformEntryPoints } = await import('../actorTransformEntryPoints.js');
	registerActorTransformEntryPoints();
	return hooks;
}

const creature = (isOwner = true, options = {}) =>
	Object.assign(standInCreature(options), { isOwner });

async function owlForm() {
	const tessa = creature();
	await startActorTransformation(tessa, { creature: standInOwl() });
	return tessa;
}

const inCompendium = () => Object.assign(creature(), { pack: 'world.monsters' });
const partyInventory = () => creature(true, { name: 'Party Inventory', type: 'partyInventory' });

beforeEach(() => {
	openActorTransformWindow.mockReset();
});

afterEach(() => {
	vi.doUnmock('../../utils/actorTransformation/openActorTransformWindow.js');
	vi.unstubAllGlobals();
});

describe('Transform in the sheet menu', () => {
	async function menuOf(actor: object): Promise<Control[]> {
		const controls = [{ label: 'Configure Sheet' }] as Control[];
		(await registered()).call('getHeaderControlsActorSheetV2', { document: actor }, controls);
		return controls;
	}

	it('is first, and opens the window', async () => {
		const tessa = creature();

		const [transform, next] = await menuOf(tessa);
		expect(transform.label).toBe('Transform');
		expect(next.label).toBe('Configure Sheet');

		transform.onClick();
		expect(openActorTransformWindow).toHaveBeenCalledExactlyOnceWith(tessa);
	});

	it('is End transformation while transformed, and one click ends it', async () => {
		const tessa = await owlForm();

		const [end] = await menuOf(tessa);
		expect(end.label).toBe('End transformation');

		end.onClick();
		await vi.waitFor(() => expect(currentActorTransform(tessa)).toBeNull());
		expect(openActorTransformWindow).not.toHaveBeenCalled();
	});

	it.each([
		['an actor the user does not own', creature(false)],
		['the Party Inventory', partyInventory()],
		['an actor in a compendium', inCompendium()],
	])('is not there for %s', async (_case, actor) => {
		expect((await menuOf(actor)).map(({ label }) => label)).toEqual(['Configure Sheet']);
	});
});

describe('Transform on the Token HUD', () => {
	async function hudOf(actor: object | null): Promise<HTMLButtonElement | null> {
		const html = document.createElement('form');
		html.innerHTML =
			'<div class="col right"><button data-action="combat"></button><div class="palette"></div></div>';
		(await registered()).call('renderNimbleTokenHUD', { actor }, html);
		const last = html.querySelector('.col.right')?.lastElementChild;
		return last instanceof HTMLButtonElement ? last : null;
	}

	it('is the last button at the right, and opens the window', async () => {
		const tessa = creature();

		const button = await hudOf(tessa);
		expect(button?.dataset.tooltip).toBe('Transform');

		button?.click();
		expect(openActorTransformWindow).toHaveBeenCalledExactlyOnceWith(tessa);
	});

	it('is End transformation while transformed, and one click ends it', async () => {
		const tessa = await owlForm();

		const button = await hudOf(tessa);
		expect(button?.getAttribute('aria-label')).toBe('End transformation');
		expect(button?.dataset.tooltip).toContain('Ends the transformation and restores your actor.');

		button?.click();
		await vi.waitFor(() => expect(currentActorTransform(tessa)).toBeNull());
	});

	it.each([
		['an actor the user does not own', creature(false)],
		['the Party Inventory', partyInventory()],
		['an actor in a compendium', inCompendium()],
		['a token with no actor', null],
	])('is not there for %s', async (_case, actor) => {
		expect(await hudOf(actor)).toBeNull();
	});
});

describe('a creature dropped on a sheet', () => {
	async function drop(actor: object, data: object, found: object | null = standInOwl()) {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => found),
		);
		const answer = (await registered()).call('dropActorSheetData', actor, {}, data);
		await Promise.resolve(answer);
		return answer;
	}

	it('opens the window with that creature, and lets other packages see the drop', async () => {
		const tessa = creature();
		const owl = standInOwl();

		const answer = await drop(tessa, { type: 'Actor', uuid: owl.uuid }, owl);

		expect(openActorTransformWindow).toHaveBeenCalledExactlyOnceWith(tessa, owl);
		expect(answer).not.toBe(false);
	});

	it.each([
		['another document', creature(), { type: 'Item', uuid: 'Item.sword' }],
		['a creature, on an actor the user does not own', creature(false), { type: 'Actor' }],
		['a creature, on the Party Inventory', partyInventory(), { type: 'Actor' }],
		['a creature, on an actor in a compendium', inCompendium(), { type: 'Actor' }],
	])('does nothing for %s', async (_case, actor, data) => {
		await drop(actor, { uuid: 'Actor.Owl', ...data });

		expect(openActorTransformWindow).not.toHaveBeenCalled();
	});

	it('gives the reason when the creature cannot be found', async () => {
		const tessa = creature();

		await drop(tessa, { type: 'Actor', uuid: 'Actor.gone' }, null);

		expect(openActorTransformWindow).toHaveBeenCalledExactlyOnceWith(tessa, null);
	});
});
