import { describe, expect, it } from 'vitest';
import type { ActorTransformQuestion } from '#types/actorTransformation.d.ts';
import { createFeaturePicksState } from '../featurePicksState.svelte.ts';

const option = (name: string) => ({
	uuid: `Item.${name}`,
	name,
	img: `${name}.webp`,
	text: `${name} text.`,
});

const question = (nodeId: string, max: number, ...names: string[]): ActorTransformQuestion => ({
	nodeId,
	options: [],
	features: { heading: 'Chimeric Boon', max, options: names.map(option) },
});

describe('the features to choose of a use window', () => {
	it('shows each Form that has features to choose, with none chosen at first', () => {
		const picks = createFeaturePicksState([
			{ nodeId: 'creature-only', options: [] },
			question('apply', 2, 'Winged', 'Climber'),
		]);

		expect(picks.questions.map(({ nodeId }) => nodeId)).toEqual(['apply']);
		expect(picks.limitText(picks.questions[0])).toBe('Choose up to 2');
		expect(picks.submitted).toEqual({ formFeatures: { apply: [] } });
	});

	it('greys the others at the limit until the player unticks one', () => {
		const picks = createFeaturePicksState([question('apply', 1, 'Winged', 'Climber')]);

		picks.toggle('apply', 'Item.Winged');

		expect(picks.isChosen('apply', 'Item.Winged')).toBe(true);
		expect(picks.isGreyed('apply', 'Item.Winged')).toBe(false);
		expect(picks.isGreyed('apply', 'Item.Climber')).toBe(true);
		picks.toggle('apply', 'Item.Climber');
		expect(picks.submitted).toEqual({ formFeatures: { apply: ['Item.Winged'] } });

		picks.toggle('apply', 'Item.Winged');

		expect(picks.isGreyed('apply', 'Item.Climber')).toBe(false);
		expect(picks.submitted).toEqual({ formFeatures: { apply: [] } });
	});

	it('submits nothing when no Form has features to choose', () => {
		expect(createFeaturePicksState([{ nodeId: 'apply', options: [] }]).submitted).toEqual({});
		expect(createFeaturePicksState().submitted).toEqual({});
	});
});
