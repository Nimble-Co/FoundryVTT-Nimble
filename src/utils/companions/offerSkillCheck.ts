import { conditionRollOptions } from '#documents/actor/conditionRollOptions.js';
import type { CheckResult } from '#types/checkResult.d.ts';
import type { ConditionRollMode } from '#types/conditionRollMode.d.ts';
import type { SkillKeyType } from '#types/skillKey.js';
import localize from '#utils/localize.js';
import { NimbleRoll } from '../../dice/NimbleRoll.js';

interface CheckOptions {
	dc: number | null;
	checkHint: string;
}

interface CheckRoller {
	rollSkillCheck?(
		skill: SkillKeyType,
		options: CheckOptions,
	): Promise<{
		roll: NimbleRoll | null;
		rollData?: { visibilityMode?: string } | null;
	}>;
	showCheckRollDialog?(
		type: 'skillCheck',
		options: CheckOptions & { skillKey: SkillKeyType; rollMode: number },
	): Promise<{
		rollFormula: string;
		visibilityMode?: string;
		conditionRollModes?: ConditionRollMode[];
	} | null>;
	getRollData?(): Record<string, unknown>;
}

export interface OfferCheck {
	actor: string;
	actorType?: string;
	permissions?: number;
	hasRoll: boolean;
	skill: SkillKeyType;
	total: number;
	dc: number | null;
	result: CheckResult | null;
	instruction: string;
	summonerLevel?: number;
}

export type OfferCheckResult =
	| { kind: 'rolled'; total: number; roll?: NimbleRoll; visibilityMode?: string }
	| { kind: 'cancelled' }
	| { kind: 'unrolled' };

/** Roll on the creature taking the offer. The activation card displays this roll with its damage. */
export default async function offerSkillCheck(
	roller: CheckRoller,
	skill: SkillKeyType,
	dc: number | null,
	ability: string,
): Promise<OfferCheckResult> {
	const options = {
		dc,
		checkHint:
			dc === null
				? localize('NIMBLE.companions.offerCheckHint', {
						skill: CONFIG.NIMBLE.skills[skill],
						ability,
					})
				: localize('NIMBLE.companions.offerCheckWithDc', {
						skill: CONFIG.NIMBLE.skills[skill],
						ability,
						dc: String(dc),
					}),
	};
	if (roller.rollSkillCheck) {
		const { roll, rollData } = await roller.rollSkillCheck(skill, options);
		if (roll?.total == null) return { kind: 'cancelled' };
		return { kind: 'rolled', total: roll.total, roll, visibilityMode: rollData?.visibilityMode };
	}

	// NPCs have the shared check dialog but no character skill ranks.
	if (!roller.showCheckRollDialog) return { kind: 'unrolled' };
	const data = await roller.showCheckRollDialog('skillCheck', {
		...options,
		skillKey: skill,
		rollMode: 0,
	});
	if (!data) return { kind: 'cancelled' };
	const roll = new NimbleRoll(
		data.rollFormula,
		roller.getRollData?.() as NimbleRoll.Data,
		conditionRollOptions(data.conditionRollModes),
	);
	await roll.evaluate();
	if (roll.total == null) return { kind: 'cancelled' };
	return { kind: 'rolled', total: roll.total, roll, visibilityMode: data.visibilityMode };
}
