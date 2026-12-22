import { fireEvent, render, screen } from '@testing-library/svelte';
import type { HealingNode } from '#types/effectTree.js';
import HealingEditorTestHarness from './HealingEditor.testHarness.svelte';

/** The editor of the first step of the tree, as the On use tab renders it. */
function editorFor(node: HealingNode) {
	const effects = [node];
	const document = { update: vi.fn(async () => undefined) };
	render(HealingEditorTestHarness, { props: { document, effects } });
	return document;
}

function healingTypeSelect(): HTMLSelectElement {
	return screen.getByRole('combobox', { name: 'Healing Type' }) as HTMLSelectElement;
}

function storedStep(document: { update: ReturnType<typeof vi.fn> }): HealingNode {
	const [changes] = document.update.mock.calls.at(-1) as [Record<string, HealingNode[]>];
	return changes['system.activation.effects'][0];
}

beforeEach(() => {
	CONFIG.NIMBLE ??= {} as never;
	(CONFIG.NIMBLE as { healingTypes: Record<string, string> }).healingTypes = {
		healing: 'Healing',
		tempHealing: 'Temporary Healing',
		setHp: 'Set HP to',
	};
});

describe('the Healing Type of a healing step', () => {
	it('stores the user as the recipient of a Set HP step', async () => {
		const document = editorFor({
			id: 'heal',
			type: 'healing',
			healingType: 'healing',
			formula: '1d6',
			parentContext: null,
			parentNode: null,
		});

		await fireEvent.change(healingTypeSelect(), { target: { value: 'setHp' } });

		expect(storedStep(document)).toMatchObject({ healingType: 'setHp', recipient: 'self' });
	});

	it('gives a step that stops being Set HP the recipient of a new healing step', async () => {
		const document = editorFor({
			id: 'heal',
			type: 'healing',
			healingType: 'setHp',
			formula: '@cost.hitDiceRoll',
			recipient: 'self',
			parentContext: null,
			parentNode: null,
		});

		await fireEvent.change(healingTypeSelect(), { target: { value: 'healing' } });

		expect(JSON.parse(JSON.stringify(storedStep(document)))).toEqual({
			id: 'heal',
			type: 'healing',
			healingType: 'healing',
			formula: '@cost.hitDiceRoll',
			parentContext: null,
			parentNode: null,
		});
	});
});
