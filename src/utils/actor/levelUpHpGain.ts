import type { FormulaActor } from '#types/formulaReferences.d.ts';
import { incrementDieSize } from '#utils/actor/hitDiceBySize.js';

interface HitDieHolder {
	classes?: Record<string, { system?: { hitDieSize?: number } } | undefined>;
	system?: { attributes?: { hitDiceSizeBonus?: number } };
}

/** The max HP that Take Average gives at a level up: the average of the hero's hit die, rounded up. */
export function averageHpGainOf(hero: HitDieHolder): number {
	const firstClass = Object.values(hero.classes ?? {})[0];
	const size = incrementDieSize(
		firstClass?.system?.hitDieSize ?? 6,
		hero.system?.attributes?.hitDiceSizeBonus ?? 0,
	);
	return Math.ceil((size + 1) / 2);
}

interface HpRollData {
	attributes?: { hp?: { max?: number } };
}

/** The actor as a formula reads it, with `gain` added to its max HP. */
export function actorWithMaxHpGain(actor: FormulaActor, gain: number): FormulaActor {
	return {
		name: actor.name,
		isOwner: actor.isOwner,
		getRollData: () => {
			const data = (actor.getRollData?.() ?? {}) as HpRollData;
			const hp = data.attributes?.hp ?? {};
			return {
				...data,
				attributes: { ...data.attributes, hp: { ...hp, max: Number(hp.max ?? 0) + gain } },
			};
		},
	};
}
