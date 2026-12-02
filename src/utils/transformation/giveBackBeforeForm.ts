import { SYSTEM_ID } from '#system';
import { preparedMaxHpOption } from '../actor/preparedMaxHpOption.js';
import { DicePoolRuleConfig } from '../dicePool/dicePoolRuleConfig.js';
import { BEFORE_FORM_FLAG, type BeforeForm } from './beforeForm.js';
import type { ValuedActor } from './valuesBeforeForm.js';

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
 * Sets each value of the record back, then removes the record in the same write. Each value is set,
 * not added, so it can run again. A dice pool goes back only when it is still there.
 */
export async function giveBackBeforeForm(
	actor: GivingBackActor,
	{ hp, tempHp, wounds, pools = [] }: BeforeForm,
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
	const updates: Record<string, unknown> = {
		[`flags.${SYSTEM_ID}.${BEFORE_FORM_FLAG}`]: new foundry.data.operators.ForcedDeletion(),
	};
	if (hp !== undefined) updates['system.attributes.hp.value'] = hp;
	if (tempHp !== undefined) updates['system.attributes.hp.temp'] = tempHp;
	if (wounds !== undefined) updates['system.attributes.wounds.value'] = wounds;
	for (const { item, id, faces } of pools) {
		if (!item && hasPool(flags, id)) updates[path(id)] = faces;
	}
	await actor.update(updates, preparedMaxHpOption());
}
