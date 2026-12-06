import { describe, expect, it } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import { chipNode, inlineUseGroups, splitByViewer } from '../inlineUseGroups.ts';

const step = (fields: Record<string, unknown>) =>
	({
		id: String(fields.id ?? fields.type),
		parentNode: null,
		parentContext: null,
		...fields,
	}) as unknown as EffectNode;

describe('inlineUseGroups', () => {
	it('puts each step with the creature it goes to, in step order, and the notes apart', () => {
		const damage = step({ type: 'damage' });
		const dazed = step({ type: 'applyEffect', id: 'dazed', recipient: 'targets' });
		const save = step({ type: 'savingThrow', savingThrowType: 'will' });
		const temp = step({ type: 'healing', id: 'temp', recipient: 'self' });
		const heal = step({ type: 'healing', id: 'heal' });
		const move = step({ type: 'move', recipient: 'self' });
		const push = step({ type: 'move', id: 'push', recipient: 'targets' });
		const mini = step({ type: 'useItem', items: [] });
		const pool = step({ type: 'pool' });
		const note = step({ type: 'note', text: 'Read me' });

		const groups = inlineUseGroups([
			[damage],
			[dazed, save, temp, heal, move, push, mini, pool, note],
		]);

		expect(groups.targets).toEqual([
			{ kind: 'damage', nodes: [damage] },
			{ kind: 'step', node: dazed },
			{ kind: 'step', node: save },
			{ kind: 'step', node: heal },
			{ kind: 'step', node: push },
		]);
		expect(groups.self.map((chip) => chip.kind === 'step' && chip.node.id)).toEqual([
			'temp',
			'move',
			'useItem',
			'pool',
		]);
		expect(groups.notes).toEqual([note]);
	});

	it('skips empty groups', () => {
		expect(inlineUseGroups([[], []])).toEqual({ targets: [], self: [], notes: [] });
	});
});

describe('splitByViewer', () => {
	it('keeps step order in each part, with the viewer chips apart from the others', () => {
		const damage = step({ type: 'damage' });
		const dazed = step({ type: 'applyEffect', id: 'dazed', recipient: 'targets' });
		const save = step({ type: 'savingThrow', savingThrowType: 'will' });
		const temp = step({ type: 'healing', id: 'temp', recipient: 'self' });
		const groups = inlineUseGroups([[damage], [dazed, save, temp]]);

		const gmSteps = new Set(['damage', 'savingThrow']);
		const { mine, theirs } = splitByViewer(groups, (chip) => gmSteps.has(chipNode(chip).type));

		expect(mine.targets.map((chip) => chipNode(chip).id)).toEqual(['damage', 'savingThrow']);
		expect(mine.self).toEqual([]);
		expect(theirs.targets.map((chip) => chipNode(chip).id)).toEqual(['dazed']);
		expect(theirs.self.map((chip) => chipNode(chip).id)).toEqual(['temp']);
	});
});
