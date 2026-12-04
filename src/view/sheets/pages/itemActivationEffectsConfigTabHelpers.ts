import type {
	ActionConsequence,
	LabeledOption,
	NodeOption,
} from '#types/components/ItemActivationEffectsConfigTab.d.ts';
import type { MoveNode } from '#types/effectTree.js';
import { NEVER_ENDED } from '#utils/actor/endConditions.js';
import localize from '#utils/localize.js';
import { moveIsUpTo } from '#utils/movement/resolveMoveDistance.js';

export const POOL_PREDICATE_PLACEHOLDER = '{ "level": { "min": 5 } }';

/** The choices of a damage step's type: No type, then each damage type. */
export function damageTypeChoices(): LabeledOption[] {
	const types = CONFIG.NIMBLE.damageTypes as Record<string, string>;
	return [
		{ value: '', label: localize('NIMBLE.damageTypes.noType') },
		...Object.entries(types).map(([value, label]) => ({ value, label: localize(label) })),
	];
}

/**
 * Available child-node options for the "Add Effect" picker. The set depends
 * on the parent node type: top-level adds (node === null) can create
 * applyEffect, damage, endConditions, healing, move, pool, savingThrow, useItem, wound;
 * damage children can additionally create damageOutcome and note; savingThrow
 * children only create applyEffect, damage, endConditions, healing, move, note,
 * wound.
 */
export function getNodeOptions(node: { type?: string } | null): NodeOption[] {
	const { saves } = CONFIG.NIMBLE;
	const nodeOptions = new Map<string, string>([
		['applyEffect', localize('NIMBLE.activationEffects.applyEffect')],
		['damage', localize('NIMBLE.activationEffects.damage')],
		['damageOutcome', localize('NIMBLE.activationEffects.damageOutcome')],
		['endConditions', localize('NIMBLE.activationEffects.endConditions')],
		['healing', localize('NIMBLE.activationEffects.healing')],
		['move', localize('NIMBLE.activationEffects.move')],
		['note', localize('NIMBLE.activationEffects.note')],
		['pool', localize('NIMBLE.activationEffects.pool')],
		['savingThrow', saves.save],
		['useItem', localize('NIMBLE.activationEffects.useItem')],
		['wound', localize('NIMBLE.activationEffects.wound')],
	]);

	const includedOptions: string[] = [];

	if (node === null) {
		includedOptions.push(
			'applyEffect',
			'damage',
			'endConditions',
			'healing',
			'move',
			'pool',
			'savingThrow',
			'useItem',
			'wound',
		);
	} else if (node.type === 'damage') {
		includedOptions.push(
			'applyEffect',
			'damage',
			'damageOutcome',
			'healing',
			'move',
			'savingThrow',
			'note',
			'endConditions',
			'wound',
		);
	} else if (node.type === 'savingThrow') {
		includedOptions.push(
			'applyEffect',
			'damage',
			'endConditions',
			'healing',
			'move',
			'note',
			'wound',
		);
	}

	return includedOptions.sort().map((option) => ({
		value: option,
		label: nodeOptions.get(option) ?? option,
	}));
}

/**
 * Outcome buckets the user can add child effects under (e.g. onCriticalHit,
 * onMiss). Driven by node type and parentContext: sharedRolls-context damage
 * exposes failedSave/passedSave; standalone damage exposes hit/miss/critical.
 */
export function getValidActionConsequences(node: {
	type?: string;
	parentContext?: string;
}): ActionConsequence[] {
	if (node.type === 'damage') {
		if (node.parentContext === 'sharedRolls') {
			return [
				['failedSave', localize('NIMBLE.activationEffects.onFailedSave')],
				['passedSave', localize('NIMBLE.activationEffects.onPassedSave')],
			];
		}
		return [
			['criticalHit', localize('NIMBLE.activationEffects.onCriticalHit')],
			['hit', localize('NIMBLE.activationEffects.onHit')],
			['miss', localize('NIMBLE.activationEffects.onMiss')],
		];
	}

	if (node.type === 'savingThrow') {
		return [
			['failedSave', localize('NIMBLE.activationEffects.onFailedSave')],
			['passedSave', localize('NIMBLE.activationEffects.onPassedSave')],
		];
	}

	return [];
}

export function prepareSavingThrowOptions(savingThrows: Record<string, string>): LabeledOption[] {
	return Object.entries(savingThrows).map(([key, value]) => ({ label: value, value: key }));
}

export function getDamageOutcomes(): LabeledOption[] {
	return [
		{ value: 'fullDamage', label: localize('NIMBLE.activationEffects.fullDamage') },
		{ value: 'halfDamage', label: localize('NIMBLE.activationEffects.halfDamage') },
	];
}

export function getDispositionOptions(): LabeledOption[] {
	return [
		{ value: 'any', label: 'Any' },
		{ value: 'friendly', label: 'Friendly' },
		{ value: 'neutral', label: 'Neutral' },
		{ value: 'hostile', label: 'Hostile' },
		{ value: 'secret', label: 'Secret' },
	];
}

export function getNoteTypes(): LabeledOption[] {
	return [
		{ value: 'general', label: localize('NIMBLE.activationEffects.general') },
		{ value: 'flavor', label: localize('NIMBLE.activationEffects.flavor') },
		{ value: 'reminder', label: localize('NIMBLE.activationEffects.reminder') },
		{ value: 'warning', label: localize('NIMBLE.activationEffects.warning') },
	];
}

export function getPoolTypes(): LabeledOption[] {
	return [
		{ value: 'dice', label: localize('NIMBLE.activationEffects.poolNode.config.poolTypeDice') },
		{ value: 'charge', label: localize('NIMBLE.activationEffects.poolNode.config.poolTypeCharge') },
	];
}

export function getPoolActions(): LabeledOption[] {
	return [
		{ value: 'rollDie', label: localize('NIMBLE.activationEffects.poolNode.config.actionRollDie') },
		{
			value: 'rollPool',
			label: localize('NIMBLE.activationEffects.poolNode.config.actionRollPool'),
		},
		{
			value: 'fillCount',
			label: localize('NIMBLE.activationEffects.poolNode.config.actionFillCount'),
		},
		{ value: 'clear', label: localize('NIMBLE.activationEffects.poolNode.config.actionClear') },
		{
			value: 'maximizeDie',
			label: localize('NIMBLE.activationEffects.poolNode.config.actionMaximizeDie'),
		},
	];
}

/** Who takes the damage of a Damage Outcome step. Unset is the targets. */
export function getDamageOutcomeRecipients(): LabeledOption[] {
	return [
		{
			value: 'targets',
			label: localize('NIMBLE.activationEffects.damageOutcomeNode.recipients.targets'),
		},
		{
			value: 'self',
			label: localize('NIMBLE.activationEffects.damageOutcomeNode.recipients.self'),
		},
	];
}

/** Who Takes It is for the outcome of an attack, not of a save, whose damage goes by each save. */
export function hasWhoTakesIt(parentNode: { type?: string } | null | undefined): boolean {
	return parentNode?.type === 'damage';
}

export function getMoveKinds(): LabeledOption[] {
	return [
		{ value: 'free', label: localize('NIMBLE.activationEffects.moveNode.kinds.free') },
		{ value: 'forced', label: localize('NIMBLE.activationEffects.moveNode.kinds.forced') },
		{ value: 'teleport', label: localize('NIMBLE.activationEffects.moveNode.kinds.teleport') },
	];
}

/** Which fields of a Move step its kind shows. A teleport crosses no ground, so it has no difficult terrain. */
export function moveStepFields(node: Pick<MoveNode, 'kind' | 'upTo'>): {
	ignoreDifficultTerrain: boolean;
	sightOnly: boolean;
	upTo: boolean;
} {
	const teleport = node.kind === 'teleport';
	return { ignoreDifficultTerrain: !teleport, sightOnly: teleport, upTo: moveIsUpTo(node) };
}

/** Who a step is for. Under On Failed Save, a Move step can also move each creature that fails. */
export function getMoveRecipients(parentContext?: string | null): LabeledOption[] {
	return [
		{ value: 'self', label: localize('NIMBLE.activationEffects.moveNode.recipients.self') },
		{ value: 'targets', label: localize('NIMBLE.activationEffects.moveNode.recipients.targets') },
		...(parentContext === 'failedSave'
			? [
					{
						value: 'savers',
						label: localize('NIMBLE.activationEffects.moveNode.recipients.saversFail'),
					},
				]
			: []),
	];
}

/** The roll mode of a Save step, added to the saver's own advantage and disadvantage. */
export function getSaveRollModes(): { value: number; label: string }[] {
	return [
		{ value: 0, label: localize('NIMBLE.activationEffects.saveRollModes.normal') },
		{ value: 1, label: localize('NIMBLE.activationEffects.saveRollModes.advantage') },
		{ value: -1, label: localize('NIMBLE.activationEffects.saveRollModes.disadvantage') },
	];
}

/** When a step for the user applies: when the item is used, or on a click of its button. */
export function getSelfAppliesOptions(): LabeledOption[] {
	return ['used', 'click'].map((value) => ({
		value,
		label: localize(`NIMBLE.activationEffects.applyEffectNode.appliesWhen.${value}`),
	}));
}

export function getMoveDirections(): LabeledOption[] {
	return ['any', 'away', 'toward'].map((value) => ({
		value,
		label: localize(`NIMBLE.activationEffects.moveNode.directions.${value}`),
	}));
}

export function getEndConditionsWhich(): LabeledOption[] {
	return ['negative', 'listed'].map((value) => ({
		value,
		label: localize(`NIMBLE.activationEffects.endConditionsNode.whichOptions.${value}`),
	}));
}

/** The conditions an End Conditions step can list: all but the states the system sets. */
export function getEndableConditions(): LabeledOption[] {
	return Object.entries(CONFIG.NIMBLE.conditions as Record<string, string>)
		.filter(([id]) => !NEVER_ENDED.has(id))
		.map(([value, label]) => ({ value, label }));
}

/** The list with the value added, or taken out when it is there. */
export function toggleInList<T extends string>(list: readonly T[], value: T): T[] {
	return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

/** When a Use an Item step uses its item. */
export function getUseItemWhen(): LabeledOption[] {
	return ['beforeCard', 'button'].map((value) => ({
		value,
		label: localize(`NIMBLE.activationEffects.useItemNode.when.${value}`),
	}));
}

/** What the use of a Use an Item step is free of. */
export function getUseItemFreeOf(): LabeledOption[] {
	return ['action', 'uses', 'mana'].map((value) => ({
		value,
		label: localize(`NIMBLE.activationEffects.useItemNode.freeOf.${value}`),
	}));
}
