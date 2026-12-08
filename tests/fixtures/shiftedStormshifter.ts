import type { ItemActorTransformation } from '../../src/models/activeEffect/nimbleEffectChoices.js';
import { actorTransformWithEffect } from '../../src/utils/actorTransformation/actorTransformWithEffect.js';
import { standInCreature } from './actorTransformation.js';

/**
 * A stand-in Stormshifter, Tessa, with a staff, a spell and a rope, after she takes the Form of
 * this pack effect. `attributes` go over her HP of 14 of 20.
 */
export async function shiftedStormshifter(
	effect: Record<string, any>,
	identifier: string,
	attributes: Record<string, unknown> = {},
) {
	const tessa = Object.assign(
		standInCreature({
			name: 'Tessa',
			system: { attributes: { hp: { value: 14, max: 20, temp: 0 }, ...attributes } },
			items: [],
		}),
		{ isOwner: true, pack: null },
	);
	await tessa.createEmbeddedDocuments('Item', [
		{ name: 'Staff', type: 'object', system: { objectType: 'weapon', identifier: 'staff' } },
		{ name: 'Zap', type: 'spell', system: { identifier: 'zap' } },
		{ name: 'Rope', type: 'object', system: { objectType: 'misc', identifier: 'rope' } },
	]);
	await actorTransformWithEffect(
		tessa as never,
		effect.system.transformation as ItemActorTransformation,
		effect,
		{ userUuid: tessa.uuid, identifier },
	);
	return tessa;
}
