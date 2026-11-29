import {
	ChecklistMigrationBase,
	type EffectSource,
	FEATURE_PREFIX,
	type FeatureSpec,
	isRuleCovered,
	type RuleSource,
} from '../ChecklistMigrationBase.js';

const DEATHLESS_RAGE: FeatureSpec = {
	sourceId: `${FEATURE_PREFIX}TlypDcFgcmWK8Vpu`,
	name: 'deathless rage',
	prepare: replaceDeathlessRageReminder,
	rules: [
		{
			type: 'resourceCost',
			disabled: false,
			id: 'deathless-rage-wound',
			identifier: '',
			label: 'Deathless Rage',
			predicate: {},
			priority: 1,
			kind: 'wounds',
			spendMode: 'fixed',
			amount: '1',
			min: '1',
			max: '1',
			beyond: 'notAllowed',
		},
		{
			type: 'actionDelta',
			disabled: false,
			id: 'deathless-rage-action',
			identifier: '',
			label: 'Deathless Rage',
			predicate: {},
			priority: 2,
			value: '1',
			timing: 'now',
			target: 'self',
			borrowFromNextTurn: false,
		},
	],
	description: {
		from: '<p>(1/turn) While Dying, you may suffer 1 Wound to gain 1 action.</p><p><em>Click this feature to use it (limited to once per turn). Mark the Wound and the extra action manually.</em></p>',
		to: '<p>(1/turn) While Dying, you may suffer 1 Wound to gain 1 action.</p>',
	},
};

const DEATHLESS_RAGE_REMINDER = 'While Dying: mark 1 Wound on your sheet and gain 1 action.';

const EAGER_FOR_BATTLE: FeatureSpec = {
	sourceId: `${FEATURE_PREFIX}ZEWdAtTukOhYFFLm`,
	name: 'eager for battle',
	prepare: removeEagerForBattleMessage,
	rules: [
		{
			type: 'chargePool',
			disabled: false,
			id: 'eager-for-battle-pool',
			identifier: 'eager-for-battle-move',
			label: 'Eager for Battle (first turn)',
			predicate: {},
			priority: 1,
			scope: 'item',
			max: '1',
			dieSize: null,
			initial: 'max',
			hidden: true,
			showAsResource: false,
			recoveries: [{ trigger: 'encounterEnd', mode: 'refresh', value: '1' }],
		},
		{
			type: 'freeMove',
			disabled: false,
			id: 'eager-for-battle-free-move',
			identifier: '',
			label: 'Eager for Battle',
			predicate: {},
			priority: 1,
			trigger: 'onTurnStart',
			poolIdentifier: '',
			distance: '2 * @dexterity',
			recipient: 'self',
			within: 12,
			direction: 'any',
			ignoresDifficultTerrain: false,
			chargePoolIdentifier: 'eager-for-battle-move',
		},
	],
};

const EAGER_FOR_BATTLE_MESSAGE: RuleSource = {
	type: 'initiativeMessage',
	formula: '2 * @dexterity',
	label: 'Eager for Battle',
	message: 'You can move {value} spaces for free on your first turn!',
};

/** What the schema adds to a saved rule. The pack message has none of these fields. */
const RULE_DEFAULTS: Record<string, unknown> = {
	disabled: false,
	identifier: '',
	predicate: {},
	priority: 1,
	suppressActivationCard: 'auto',
};

/** Older copies of the pack message have no id, so its other fields name it. */
function isPackMessage(rule: RuleSource): boolean {
	return Object.entries(rule).every(([field, value]) => {
		if (field === 'id') return true;
		const expected = EAGER_FOR_BATTLE_MESSAGE[field] ?? RULE_DEFAULTS[field];
		return JSON.stringify(value) === JSON.stringify(expected);
	});
}

/** Whether the copy can take every rule of the feature, so it never gets only some of them. */
function canAddEveryRule(rules: RuleSource[], spec: FeatureSpec): boolean {
	return (spec.rules ?? []).every((wanted) => !isRuleCovered(rules, wanted));
}

function hasWoundStep(node: unknown): boolean {
	if (Array.isArray(node)) return node.some(hasWoundStep);
	if (!node || typeof node !== 'object') return false;
	return (node as EffectSource).type === 'wound' || Object.values(node).some(hasWoundStep);
}

/**
 * Takes the pack reminder off a card with no Wound or action of its own, so no copy
 * gets one without the other, or either of them twice.
 */
function replaceDeathlessRageReminder(source: any): boolean {
	const steps: unknown = source.system.activation?.effects;
	const rules: RuleSource[] = source.system.rules ?? [];
	if (!Array.isArray(steps) || !Array.isArray(rules) || hasWoundStep(steps)) return false;
	const hasOwn = rules.some(
		(rule) =>
			rule?.type === 'actionDelta' || (rule?.type === 'resourceCost' && rule.kind === 'wounds'),
	);
	if (hasOwn || !canAddEveryRule(rules, DEATHLESS_RAGE)) return false;

	const index = steps.findIndex(
		(step) => step?.type === 'note' && step.text === DEATHLESS_RAGE_REMINDER,
	);
	if (index < 0) return false;
	steps.splice(index, 1);
	return true;
}

/** Takes the pack message off a copy with no free move of its own and no changed message. */
function removeEagerForBattleMessage(source: any): boolean {
	const rules: RuleSource[] = source.system.rules ?? [];
	if (!Array.isArray(rules) || !canAddEveryRule(rules, EAGER_FOR_BATTLE)) return false;
	const messages = rules.filter((rule) => rule?.type === 'initiativeMessage');
	if (rules.some((rule) => rule?.type === 'freeMove') || !messages.every(isPackMessage)) {
		return false;
	}
	source.system.rules = rules.filter((rule) => !messages.includes(rule));
	return true;
}

/**
 * Brings existing copies of two Savage Arsenal features up to the pack.
 *
 * Deathless Rage gets its Wound cost and its action in place of the manual reminder. Eager
 * for Battle gets its first-turn move in place of the Initiative message. A copy where a GM
 * changed or added one of these parts, or where another rule stops one of the new rules,
 * stays as it is. A second run changes nothing.
 */
class Migration112SavageArsenal extends ChecklistMigrationBase {
	static override readonly version = 112;

	override readonly version = Migration112SavageArsenal.version;

	override readonly title = 'Deathless Rage and Eager for Battle';

	protected override readonly classIdentifier = 'berserker';

	protected override readonly passName = 'the Savage Arsenal pass';

	protected override readonly features: FeatureSpec[] = [DEATHLESS_RAGE, EAGER_FOR_BATTLE];
}

export { Migration112SavageArsenal };
