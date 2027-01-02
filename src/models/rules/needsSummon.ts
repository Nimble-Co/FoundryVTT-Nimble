import { SUMMON_NEEDS_PATH, type SummonNeed } from '../../utils/summons/summonNeeds.js';
import { NimbleBaseRule } from './base.js';

function schema() {
	const { fields } = foundry.data;

	return {
		summonIdentifier: new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			label: 'NIMBLE.rules.needsSummon.summonIdentifier.label',
			hint: 'NIMBLE.rules.needsSummon.summonIdentifier.hint',
		}),
		scaleWithSummon: new fields.BooleanField({
			required: true,
			nullable: false,
			initial: false,
			label: 'NIMBLE.rules.needsSummon.scale',
			hint: 'NIMBLE.rules.needsSummon.scaleHint',
		}),
		type: new fields.StringField({ required: true, nullable: false, initial: 'needsSummon' }),
	};
}

declare namespace NeedsSummonRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/** Holds an item back until a Summon rule has its creature in play. */
class NeedsSummonRule extends NimbleBaseRule<NeedsSummonRule.Schema> {
	static override group = 'grants';
	static override description = 'NIMBLE.rules.needsSummon.description';
	static override icon = 'fa-solid fa-link';

	declare summonIdentifier: string;
	declare scaleWithSummon: boolean;

	static override defineSchema(): NeedsSummonRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(new Map([['summonIdentifier', 'string']]));
	}

	override afterPrepareData(): void {
		if (!this.isOnActor) return;
		if (!this.test()) return;
		if (this.summonIdentifier.trim() === '') return;

		const parent = this.parentDocument as { id?: string | null };
		if (typeof parent.id !== 'string') return;

		this.pushToActorSystemArray<SummonNeed>(SUMMON_NEEDS_PATH, {
			itemId: parent.id,
			summonIdentifier: this.summonIdentifier,
			...(this.scaleWithSummon ? { scaleWithSummon: true } : {}),
		});
	}
}

export { NeedsSummonRule };
