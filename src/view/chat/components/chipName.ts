import { applyEffectSource } from '#utils/chat/applyEffectFromCard.ts';
import localize from '#utils/localize.ts';
import { endConditionsRow } from './endConditionsRow.ts';
import { chipNode, type UseChip } from './inlineUseGroups.ts';
import { woundRow } from './woundRow.ts';

const W = 'NIMBLE.chat.events.inlineUse';

/** The short word of a chip, for the line that folds the chips of other users. */
export function chipName(chip: UseChip, card: unknown): string {
	const node = chipNode(chip);
	const config = CONFIG.NIMBLE as unknown as Record<string, Record<string, string>>;
	switch (node.type) {
		case 'damage':
		case 'damageOutcome': {
			const types = chip.kind === 'damage' ? chip.nodes.map((each) => each.damageType) : [];
			const words = [...new Set(types.map((type) => (type ? config.damageTypes[type] : '')))];
			return words.filter(Boolean).join(' + ') || localize('NIMBLE.chat.applyDamage');
		}
		case 'healing':
			return node.healingType === 'tempHealing'
				? localize(`${W}.tempHpChip`)
				: localize('NIMBLE.chat.healing');
		case 'applyEffect':
			return applyEffectSource(card as never, node)?.name ?? '';
		case 'wound':
			return woundRow({
				node,
				applied: {},
				canApply: false,
				hasRecipient: false,
				localize,
				format: localize,
			}).name;
		case 'endConditions':
			return endConditionsRow({
				node,
				ended: {},
				conditionNames: config.conditions,
				canApply: false,
				hasRecipient: false,
				localize,
				format: localize,
			}).name;
		case 'useItem':
			return node.items.map((item) => item.name).join(', ');
		case 'savingThrow': {
			const key = node.saveType ?? node.savingThrowType;
			return config.saves[`${key}Save`] ?? config.saves.save ?? '';
		}
		case 'move':
			return localize(`${W}.${node.kind === 'forced' ? 'moveForcedBare' : 'moveBare'}`);
		case 'pool':
			return node.poolIdentifier;
		default:
			return '';
	}
}
