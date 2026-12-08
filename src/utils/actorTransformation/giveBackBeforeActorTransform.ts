import { SYSTEM_ID } from '#system';
import { ACTOR_HP_PATHS, ACTOR_WOUNDS_PATHS } from '../actor/actorHpChangePaths.js';
import { preparedMaxHpOption } from '../actor/preparedMaxHpOption.js';
import { DicePoolRuleConfig } from '../dicePool/dicePoolRuleConfig.js';
import { BEFORE_ACTOR_TRANSFORM_FLAG, type BeforeActorTransform } from './beforeActorTransform.js';
import type { ValuedActor } from './valuesBeforeActorTransform.js';

export interface GivingBackActor extends ValuedActor {
	update(changes: object, options?: object): Promise<unknown>;
	updateEmbeddedDocuments(type: 'Item', updates: object[], options?: object): Promise<unknown>;
}

const skipPoolSync = () => ({ [DicePoolRuleConfig.flagScope]: { skipDicePoolSync: true } });

const hasPool = (flags: object | null | undefined, id: string) =>
	!!foundry.utils.getProperty(
		flags ?? {},
		`${DicePoolRuleConfig.flagScope}.${DicePoolRuleConfig.flagKey}.${id}`,
	);

/**
 * Sets each value of the record back, then removes the record in the same write, with the system's
 * flags when they hold only the record, so the stored data is as before. Each value is set, not
 * added, so it can run again. A dice pool goes back only when it is still there.
 */
export async function giveBackBeforeActorTransform(
	actor: GivingBackActor,
	{ hp, tempHp, wounds, pools = [] }: BeforeActorTransform,
): Promise<void> {
	const path = (id: string) => `${DicePoolRuleConfig.flagPath}.${id}.faces`;
	const items = new Map([...actor.items].map((item) => [item.id, item]));
	const itemUpdates = pools.flatMap(({ item, id, faces }) => {
		const owner = item ? items.get(item) : null;
		return owner && hasPool(owner.flags, id) ? [{ _id: item, [path(id)]: faces }] : [];
	});
	if (itemUpdates.length) {
		await actor.updateEmbeddedDocuments('Item', itemUpdates, skipPoolSync());
	}

	const { flags } = actor.toObject();
	const scope = foundry.utils.getProperty(flags ?? {}, SYSTEM_ID) as object | undefined;
	const onlyRecord = Object.keys(scope ?? {}).every((key) => key === BEFORE_ACTOR_TRANSFORM_FLAG);
	const updates: Record<string, unknown> = {
		[onlyRecord ? `flags.${SYSTEM_ID}` : `flags.${SYSTEM_ID}.${BEFORE_ACTOR_TRANSFORM_FLAG}`]:
			new foundry.data.operators.ForcedDeletion(),
	};
	if (hp !== undefined) updates[ACTOR_HP_PATHS.value] = hp;
	if (tempHp !== undefined) updates[ACTOR_HP_PATHS.temp] = tempHp;
	if (wounds !== undefined) updates[ACTOR_WOUNDS_PATHS.value] = wounds;
	for (const { item, id, faces } of pools) {
		if (!item && hasPool(flags, id)) updates[path(id)] = faces;
	}
	await actor.update(updates, preparedMaxHpOption());
}
