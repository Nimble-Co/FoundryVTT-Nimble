import { ACTOR_TRANSFORM_ABILITY_KIND_OF_SUBTYPE } from '../../../models/activeEffect/nimbleEffectChoices.js';
import { placeOf } from '../shared/placeOf.ts';
import type { ItemLike } from '../shared/sheetSource.ts';
import type { HeroActorLike } from './heroSource.ts';

/** A monster ability in a list: an action under its attack sequence is indented. */
export interface PlacedAbility {
	item: ItemLike;
	indent: boolean;
}

const isAction = (item: ItemLike) =>
	ACTOR_TRANSFORM_ABILITY_KIND_OF_SUBTYPE[String(item.system.subtype || 'feature')] === 'actions';

/** Each action comes after its attack sequence, in the order of the creature. */
function placed(items: ItemLike[]): PlacedAbility[] {
	const ids = new Set(items.map((item) => item.id));
	const parentOf = (item: ItemLike) => {
		const parent = String(item.system.parentItemId ?? '');
		return ids.has(parent) ? parent : '';
	};
	return items
		.filter((item) => !parentOf(item))
		.flatMap((item) => [
			{ item, indent: false },
			...items
				.filter((child) => parentOf(child) === item.id)
				.map((child) => ({ item: child, indent: true })),
		]);
}

/**
 * The monster abilities that a tab of the hero sheet shows: Actions and attack sequences on Actions,
 * other abilities on Features. A reaction goes with the reactions, not here. The abilities of the
 * Form are apart from the others.
 */
export function monsterAbilitiesOf(
	actor: HeroActorLike,
	tab: 'actions' | 'features',
): { form: PlacedAbility[]; others: PlacedAbility[] } {
	const shown = actor.items.filter(
		(item) =>
			item.type === 'monsterFeature' &&
			placeOf(item) !== 'reaction' &&
			isAction(item) === (tab === 'actions'),
	);
	const ofActorTransform = (item: ItemLike) => !!item.formId && item.formId === actor.form?.id;
	return {
		form: placed(shown.filter(ofActorTransform)),
		others: placed(shown.filter((item) => !ofActorTransform(item))),
	};
}
