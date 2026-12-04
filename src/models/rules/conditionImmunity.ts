import { NimbleBaseRule } from './base.js';

function schema() {
	const { fields } = foundry.data;

	return {
		conditions: new fields.ArrayField(
			new fields.StringField({
				required: true,
				nullable: false,
				blank: false,
				// The object form makes the tag group render "Soul Burned" instead of the raw
				// `soul_burned` id.
				choices: () => CONFIG.NIMBLE.conditions,
			}),
			{
				required: true,
				nullable: false,
				initial: [],
				label: 'NIMBLE.rules.conditionImmunity.conditions.label',
				hint: 'NIMBLE.rules.conditionImmunity.conditions.hint',
			},
		),
		alsoWhenHeld: new fields.BooleanField({
			required: true,
			nullable: false,
			initial: false,
			label: 'NIMBLE.rules.conditionImmunity.alsoWhenHeld.label',
			hint: 'NIMBLE.rules.conditionImmunity.alsoWhenHeld.hint',
		}),
		type: new fields.StringField({ required: true, nullable: false, initial: 'conditionImmunity' }),
	};
}

declare namespace ConditionImmunityRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

interface ActorSystem {
	system: {
		conditionImmunities?: Set<string>;
	};
}

/**
 * Rule that grants immunity to one or more conditions.
 * Immune conditions are accumulated in a Set on the actor and checked
 * by the nimble.preApplyCondition hook listener to block application.
 * With `alsoWhenHeld`, the actor holds them instead (see `_holdConditions`).
 */
class ConditionImmunityRule extends NimbleBaseRule<ConditionImmunityRule.Schema> {
	static override group = 'conditions';
	static override description = 'NIMBLE.rules.conditionImmunity.description';
	static override icon = 'fa-solid fa-shield-virus';

	declare conditions: string[];

	declare alsoWhenHeld: boolean;

	static override defineSchema(): ConditionImmunityRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(
			new Map([
				['conditions', 'string[]'],
				['alsoWhenHeld', 'boolean'],
			]),
		);
	}

	override afterPrepareData(): void {
		if (!this.isOnActor) return;
		if (!this.test()) return;
		if (this.conditions.length === 0) return;

		const { actor } = this;
		const actorSystem = actor as object as ActorSystem;

		if (!actorSystem.system.conditionImmunities) {
			foundry.utils.setProperty(actor.system, 'conditionImmunities', new Set<string>());
		}

		for (const condition of this.conditions) {
			actorSystem.system.conditionImmunities!.add(condition);
		}
	}
}

export { ConditionImmunityRule };
