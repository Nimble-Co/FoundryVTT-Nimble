import { ruleLabel } from '../../utils/actor/actorRules.js';
import { incrementDieSize } from '../../utils/actor/hitDiceBySize.js';
import { NimbleBaseRule } from './base.js';

function schema() {
	const { fields } = foundry.data;
	return {
		type: new fields.StringField({ required: true, nullable: false, initial: 'initiativeHitDice' }),
	};
}

declare namespace InitiativeHitDiceRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

interface ClassLike {
	type?: string;
	identifier?: string;
	system?: { hitDieSize?: number };
}

/**
 * Rolling Initiative gives one Temporary Hit Die for each starting action. The dice
 * have the size of the class that has the feature. With Feature Effects off, a
 * button on the Initiative card gives them.
 */
class InitiativeHitDiceRule extends NimbleBaseRule<InitiativeHitDiceRule.Schema> {
	static override group = 'resource';
	static override description = 'NIMBLE.rules.initiativeHitDice.description';
	static override icon = 'fa-solid fa-dice-d20';

	static override defineSchema(): InitiativeHitDiceRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	/** What the rule gives now. Null when its condition does not hold or the hero has no class. */
	get initiativeHitDiceSpec(): { feature: string; dieSize: number } | null {
		if (!this.isOnActor || !this.test()) return null;
		const actor = this.actor as unknown as {
			items?: Iterable<ClassLike>;
			system?: { attributes?: { hitDiceSizeBonus?: number } };
		};
		const classes = [...(actor?.items ?? [])].filter((item) => item.type === 'class');
		const featureClass = (this.item?.system as { class?: string } | undefined)?.class ?? '';
		const size =
			Number(
				classes.find((cls) => featureClass && cls.identifier === featureClass)?.system?.hitDieSize,
			) || Math.max(0, ...classes.map((cls) => Number(cls.system?.hitDieSize) || 0));
		if (!size) return null;
		return {
			feature: ruleLabel(this),
			dieSize: incrementDieSize(size, actor.system?.attributes?.hitDiceSizeBonus ?? 0),
		};
	}
}

export { InitiativeHitDiceRule };
