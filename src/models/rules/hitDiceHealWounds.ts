import { NimbleBaseRule } from './base.js';

function schema() {
	const { fields } = foundry.data;

	return {
		hpPerWound: new fields.NumberField({
			required: true,
			nullable: false,
			initial: 10,
			min: 1,
			integer: true,
			label: 'NIMBLE.rules.hitDiceHealWounds.hpPerWound.label',
			hint: 'NIMBLE.rules.hitDiceHealWounds.hpPerWound.hint',
		}),
		type: new fields.StringField({ required: true, nullable: false, initial: 'hitDiceHealWounds' }),
	};
}

declare namespace HitDiceHealWoundsRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/**
 * After the roll of a Hit Dice heal, the player can heal 1 Wound in place of each `hpPerWound` HP.
 * The heal reads it through `hitDiceWoundHealOf`.
 */
class HitDiceHealWoundsRule extends NimbleBaseRule<HitDiceHealWoundsRule.Schema> {
	static override group = 'resource';
	static override description = 'NIMBLE.rules.hitDiceHealWounds.description';
	static override icon = 'fa-solid fa-mountain';

	declare hpPerWound: number;

	static override defineSchema(): HitDiceHealWoundsRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(new Map([['hpPerWound', 'number']]));
	}
}

export { HitDiceHealWoundsRule };
