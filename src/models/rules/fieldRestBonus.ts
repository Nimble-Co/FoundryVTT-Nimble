import type { FieldRestBonus } from '#utils/actor/fieldRestBonuses.js';
import { withWidget } from './_widgetOption.js';
import { NimbleBaseRule } from './base.js';

function schema() {
	const { fields } = foundry.data;

	return {
		value: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '1',
				label: 'NIMBLE.rules.fieldRestBonus.value.label',
				hint: 'NIMBLE.rules.fieldRestBonus.value.hint',
				widget: 'formula',
			}),
		),
		type: new fields.StringField({ required: true, nullable: false, initial: 'fieldRestBonus' }),
	};
}

declare namespace FieldRestBonusRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/**
 * HP added once to the hero's next Field Rest heal when Hit Dice are spent. The Field Rest window
 * shows it as a ticked line with the name of the creature that gave it.
 */
class FieldRestBonusRule extends NimbleBaseRule<FieldRestBonusRule.Schema> {
	static override group = 'bonuses';
	static override description = 'NIMBLE.rules.fieldRestBonus.description';
	static override icon = 'fa-solid fa-heart-circle-plus';

	declare value: string;

	static override defineSchema(): FieldRestBonusRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(new Map([['value', 'string']]));
	}

	prePrepareData(): void {
		if (!this.isOnActor || this.actor.type !== 'character') return;
		if (!this.test()) return;

		const amount = Math.floor(Number(this.resolveFormula(this.value)) || 0);
		if (amount < 1) return;

		const { system } = this.actor;
		const listed = (foundry.utils.getProperty(system, 'attributes.fieldRestBonuses') ??
			[]) as FieldRestBonus[];
		// Two copies of one effect (two Songweavers) have the same rule id.
		listed.push({
			id: `${this.parentDocument.uuid}.${this.id}`,
			label: this.label || this.item?.name || '',
			source: this.item?.actor?.name ?? null,
			amount,
		});
		foundry.utils.setProperty(system, 'attributes.fieldRestBonuses', listed);
	}
}

export { FieldRestBonusRule };
