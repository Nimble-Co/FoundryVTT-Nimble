import { RESOURCE_COST_KINDS } from '../../utils/cost/resourceCost.js';
import {
	DIE_CHANGE_MODES,
	DIE_OUTCOMES,
	KEEP_OUTCOMES,
	REROLL_KEPT,
	REROLL_LEFT_OUT_REASONS,
	REROLL_SIDES,
	REROLL_TRIGGERS,
	RESULT_CHANGES,
	ROLL_USES,
} from '../../utils/incomingReactions/incomingReactionEntry.js';
import { AFTER_MOVE_CHECKS, GRANTED_WEAPON_KINDS } from '../rules/grantActivation.js';

const { fields } = foundry.data;

export const metadata = () => ({
	actorName: new fields.StringField({ required: true, initial: '', nullable: false }),
	actorType: new fields.StringField({ required: true, initial: '', nullable: false }),
	image: new fields.StringField({ required: true, initial: '', nullable: false }),
	permissions: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
	rollMode: new fields.NumberField({ required: true, nullable: false, initial: 0, integer: true }),
});

/** The actor that made a check, and its token when it has one. */
export const roller = () => ({
	actorUuid: new fields.StringField({ required: false, nullable: true, initial: null }),
	tokenUuid: new fields.StringField({ required: false, nullable: true, initial: null }),
});

/** The DC a check is made against, when its source gives one. */
export const checkDC = () => ({
	dc: new fields.NumberField({ required: false, nullable: true, initial: null }),
});

/** Whether the activated item made its user concentrate. */
export const concentration = () => ({
	concentration: new fields.BooleanField({ required: true, initial: false, nullable: false }),
});

export const targets = () => ({
	targets: new fields.ArrayField(new fields.StringField({ required: true, nullable: false }), {
		required: true,
		nullable: false,
		initial: [],
	}),
});

/** What the use spent or sacrificed through Spend or Sacrifice rules: one line each on the card. */
export const costs = () => ({
	costs: new fields.ArrayField(
		new fields.SchemaField({
			kind: new fields.StringField({
				required: true,
				nullable: false,
				initial: 'mana',
				choices: [...RESOURCE_COST_KINDS],
			}),
			amount: new fields.NumberField({ required: true, nullable: false, initial: 0, min: 0 }),
			source: new fields.StringField({ required: true, nullable: false, initial: '' }),
			roll: new fields.StringField({ required: false, nullable: false, blank: true, initial: '' }),
			rolled: new fields.NumberField({ required: false, nullable: true, initial: null, min: 0 }),
		}),
		{ required: true, nullable: false, initial: [] },
	),
});

/** The lines the Spell or Attack Options of the use put on the card. */
export const optionNotes = () => ({
	optionNotes: new fields.ArrayField(new fields.StringField({ required: true, nullable: false }), {
		required: true,
		nullable: false,
		initial: [],
	}),
});

/** Schema for tracking applied healing on activation cards */
export const appliedHealing = () => ({
	appliedHealing: new fields.ObjectField({ required: false, nullable: false, initial: {} }),
});

/** The damage an activation card actually removed, one entry per target. */
export const appliedDamage = () => ({
	appliedDamage: new fields.ObjectField({ required: false, nullable: false, initial: {} }),
});

/**
 * Pending granted-activation offers (e.g. "a targeted ally may immediately
 * make a weapon attack"). Stamped onto the card by the activating client from
 * the used item's grantActivation rules. Offers carry no expiry — like the
 * incoming reactions below, they remain available until used.
 */
export const grantedActionOffers = () => ({
	grantedActionOffers: new fields.ArrayField(
		new fields.SchemaField({
			id: new fields.StringField({ required: true, nullable: false, initial: '' }),
			targetActorUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
			label: new fields.StringField({ required: true, nullable: false, initial: '' }),
			activationType: new fields.StringField({
				required: true,
				nullable: false,
				initial: 'weaponAttack',
				choices: ['weaponAttack'],
			}),
			ruleId: new fields.StringField({ required: true, nullable: false, initial: '' }),
			sourceItemUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
			free: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			spendsReaction: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			weaponKind: new fields.StringField({
				required: true,
				nullable: false,
				initial: 'any',
				choices: [...GRANTED_WEAPON_KINDS],
			}),
			allowsCantrips: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			ignoresRushed: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			condition: new fields.StringField({ required: true, nullable: false, initial: '' }),
			targetCount: new fields.NumberField({
				required: true,
				nullable: false,
				integer: true,
				min: 0,
				initial: 0,
			}),
			targetedCount: new fields.NumberField({
				required: true,
				nullable: false,
				integer: true,
				min: 0,
				initial: 0,
			}),
			afterMove: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			afterMoveCheck: new fields.StringField({
				required: true,
				nullable: false,
				initial: 'none',
				choices: [...AFTER_MOVE_CHECKS],
			}),
			afterMoveFlagKey: new fields.StringField({ required: true, nullable: false, initial: '' }),
			afterMoveMinEnemies: new fields.NumberField({
				required: true,
				nullable: false,
				integer: true,
				min: 1,
				initial: 1,
			}),
			afterMoveStatus: new fields.StringField({ required: true, nullable: false, initial: '' }),
			used: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			usedBy: new fields.StringField({ required: false, nullable: true, initial: null }),
			usedWith: new fields.SchemaField(
				{
					name: new fields.StringField({ required: true, nullable: false, initial: '' }),
					uuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
				},
				{ required: false, nullable: true, initial: null },
			),
		}),
		{ required: true, nullable: false, initial: [] },
	),
});

/**
 * Movement Offers made by this card's `move` effect nodes, one per node and
 * recipient, stamped when the card is posted or a target is added. The active
 * GM settles each one after the recipient's next Movement, lapses it when the
 * combat turn ends, or untracks it when a toggle that gates offers changes.
 */
export const movementOffers = () => ({
	movementOffers: new fields.ArrayField(
		new fields.SchemaField({
			id: new fields.StringField({ required: true, nullable: false, initial: '' }),
			nodeId: new fields.StringField({ required: true, nullable: false, initial: '' }),
			tokenUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
			name: new fields.StringField({ required: true, nullable: false, initial: '' }),
			kind: new fields.StringField({
				required: true,
				nullable: false,
				initial: 'free',
				choices: ['free', 'forced', 'teleport'],
			}),
			spaces: new fields.NumberField({
				required: true,
				nullable: false,
				initial: 0,
				integer: true,
				min: 0,
			}),
			ignoreDifficultTerrain: new fields.BooleanField({
				required: true,
				nullable: false,
				initial: false,
			}),
			sightOnly: new fields.BooleanField({ required: false, nullable: false, initial: false }),
			state: new fields.StringField({
				required: true,
				nullable: false,
				initial: 'open',
				choices: ['open', 'taken', 'unused', 'lapsed', 'untracked'],
			}),
			usedBy: new fields.StringField({ required: false, nullable: true, initial: null }),
			movedSpaces: new fields.NumberField({
				required: false,
				nullable: true,
				initial: null,
				integer: true,
				min: 0,
			}),
			stopped: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			conditional: new fields.BooleanField({ required: true, nullable: false, initial: false }),
		}),
		{ required: true, nullable: false, initial: [] },
	),
});

/**
 * Pending interactive offers stamped onto an attack card: defender-side
 * reactions (redirect to self), rerolls from either side, and attacker-side
 * spends such as `spendPoolForDamage`. Snapshotted at card creation by the
 * attacker's client; `kind` is an open extension point for future offer types.
 *
 * `forceReroll`, `rerollTrigger` and `rerollWithDisadvantage` are legacy: old
 * cards still hold them, so the schema accepts them, but nothing makes them.
 */
export const incomingReactions = () => ({
	incomingReactions: new fields.ArrayField(
		new fields.SchemaField({
			id: new fields.StringField({ required: true, nullable: false, initial: '' }),
			kind: new fields.StringField({
				required: true,
				nullable: false,
				choices: ['forceReroll', 'redirectToSelf', 'spendPoolForDamage', 'reroll'],
			}),
			source: new fields.StringField({
				required: true,
				nullable: false,
				initial: 'rule',
				choices: ['baseline', 'rule'],
			}),
			actorUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
			tokenUuid: new fields.StringField({ required: false, nullable: true, initial: null }),
			targetTokenUuid: new fields.StringField({ required: false, nullable: true, initial: null }),
			label: new fields.StringField({ required: true, nullable: false, initial: '' }),
			ruleId: new fields.StringField({ required: true, nullable: false, initial: '' }),
			itemUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
			used: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			side: new fields.StringField({
				required: false,
				nullable: true,
				initial: null,
				choices: [...REROLL_SIDES],
			}),
			oncePerRoll: new fields.BooleanField({ required: false, nullable: false, initial: false }),
			// reroll only: a Change a Die entry changes a die, a Make It a Crit entry makes a crit.
			use: new fields.StringField({
				required: false,
				nullable: false,
				initial: 'reroll',
				choices: [...ROLL_USES],
			}),
			effect: new fields.StringField({ required: false, nullable: true, initial: null }),
			needsDieAtMax: new fields.BooleanField({ required: false, nullable: false, initial: false }),
			useIndex: new fields.NumberField({
				required: false,
				nullable: true,
				initial: null,
				integer: true,
			}),
			needsCritBonusDice: new fields.BooleanField({
				required: false,
				nullable: false,
				initial: false,
			}),
			hint: new fields.StringField({ required: false, nullable: false, blank: true, initial: '' }),
			anotherStat: new fields.BooleanField({ required: false, nullable: false, initial: false }),
			leftOut: new fields.SchemaField(
				{
					reason: new fields.StringField({
						required: true,
						nullable: false,
						choices: [...REROLL_LEFT_OUT_REASONS],
					}),
					spaces: new fields.NumberField({ required: false, nullable: true, initial: null }),
					reach: new fields.NumberField({ required: false, nullable: true, initial: null }),
				},
				{ required: false, nullable: true, initial: null },
			),
			// Legacy forceReroll fields, kept so old cards validate.
			rerollTrigger: new fields.StringField({
				required: false,
				nullable: false,
				initial: 'always',
				choices: ['always', 'hit', 'criticalHit'],
			}),
			rerollWithDisadvantage: new fields.BooleanField({
				required: false,
				nullable: false,
				initial: false,
			}),
			// Gate on the attack's resolved outcome, applied before the offer is
			// stamped.
			outcomeTrigger: new fields.StringField({
				required: false,
				nullable: true,
				initial: null,
				choices: [...REROLL_TRIGGERS],
			}),
			// What a spend offer did once used, as components rather than a
			// sentence: the attribution line is localized at render time, so a
			// note written by an English client must not render in English
			// everywhere else.
			usedAmount: new fields.NumberField({ required: false, nullable: true, initial: null }),
			usedPoolLabel: new fields.StringField({ required: false, nullable: false, initial: '' }),
			usedFaces: new fields.ArrayField(
				new fields.NumberField({ required: true, nullable: false }),
				{ required: false, nullable: false, initial: [] },
			),
		}),
		{ required: true, nullable: false, initial: [] },
	),
});

/** Old cards name the effect of the option window `choiceTable`. */
function migrateOptionWindowEffect(entries: Record<string, unknown>[]): void {
	for (const entry of entries) {
		if (entry?.effect === 'choiceTable') entry.effect = 'optionWindow';
	}
}

/** Gives the reaction rows of an old card the names the schema uses now. */
export function migrateIncomingReactions(source: Record<string, unknown>): void {
	const entries = source.incomingReactions;
	if (!Array.isArray(entries)) return;
	migrateOptionWindowEffect(entries);
	for (const entry of entries as Record<string, unknown>[]) {
		if (!entry || typeof entry !== 'object' || !('oncePerAttack' in entry)) continue;
		entry.oncePerRoll ??= entry.oncePerAttack;
		delete entry.oncePerAttack;
	}
}

const rerollDieResult = () =>
	new fields.SchemaField(
		{
			value: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
			outcome: new fields.StringField({
				required: true,
				nullable: true,
				initial: null,
				choices: [...DIE_OUTCOMES],
			}),
		},
		{ required: true, nullable: true, initial: null },
	);

/**
 * The rerolls of an attack card's last action, for its history lines, and
 * whether a discarded crit still triggers when-crit abilities. A new action
 * replaces `rerolls`; `discardedCritTriggers` stays on once set.
 * `discardedCritTriggersFired` is set once the targets' crit triggers for
 * that discarded crit have fired, so they fire once per card.
 */
const rerollRecord = () =>
	new fields.SchemaField({
		entryId: new fields.StringField({ required: true, nullable: false, initial: '' }),
		itemUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
		ruleId: new fields.StringField({ required: true, nullable: false, initial: '' }),
		label: new fields.StringField({ required: true, nullable: false, initial: '' }),
		actorUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
		faces: new fields.NumberField({ required: true, nullable: true, initial: null }),
		previous: rerollDieResult(),
		next: rerollDieResult(),
		usesLeft: new fields.NumberField({ required: true, nullable: true, initial: null }),
		noActionLeft: new fields.BooleanField({ required: false, nullable: false, initial: false }),
		severalDice: new fields.ArrayField(new fields.ObjectField(), { required: false }),
		woundsGained: new fields.NumberField({
			required: true,
			nullable: false,
			initial: 0,
			integer: true,
			min: 0,
		}),
		kept: new fields.StringField({
			required: false,
			nullable: true,
			initial: null,
			choices: [...REROLL_KEPT],
		}),
		keptTotal: new fields.NumberField({ required: false, nullable: true, initial: null }),
		dropped: new fields.NumberField({ required: false, nullable: true, initial: null }),
		changes: new fields.ArrayField(rollChange(), { required: false, nullable: false, initial: [] }),
		automatic: new fields.BooleanField({ required: false, nullable: false, initial: false }),
		grants: new fields.ArrayField(rerollGrant(), { required: false, nullable: false, initial: [] }),
		use: new fields.StringField({
			required: false,
			nullable: false,
			initial: 'reroll',
			choices: [...ROLL_USES],
		}),
		effect: new fields.StringField({ required: false, nullable: true, initial: null }),
		change: new fields.SchemaField(
			{
				mode: new fields.StringField({
					required: true,
					nullable: false,
					initial: 'set',
					choices: [...DIE_CHANGE_MODES],
				}),
				value: new fields.NumberField({
					required: true,
					nullable: false,
					initial: 0,
					integer: true,
				}),
			},
			{ required: false, nullable: true, initial: null },
		),
		stat: new fields.StringField({ required: false, nullable: false, blank: true, initial: '' }),
		cannotMissBy: new fields.StringField({
			required: false,
			nullable: false,
			blank: true,
			initial: '',
		}),
	});

const rollChange = () =>
	new fields.SchemaField({
		key: new fields.StringField({ required: true, nullable: false, initial: '' }),
		kind: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'rollMode',
			choices: ['rollMode', 'extraDamage'],
		}),
		label: new fields.StringField({ required: true, nullable: false, initial: '' }),
		value: new fields.NumberField({ required: true, nullable: false, initial: 0, integer: true }),
	});

/** What one creature got from a use of a reroll. */
const rerollGrant = () =>
	new fields.SchemaField({
		actorUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
		name: new fields.StringField({ required: true, nullable: false, initial: '' }),
		tempHp: new fields.SchemaField(
			{
				amount: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
				had: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
				keeps: new fields.NumberField({ required: true, nullable: true, initial: null }),
				source: new fields.StringField({ required: true, nullable: false, initial: '' }),
			},
			{ required: false, nullable: true, initial: null },
		),
		actions: new fields.SchemaField(
			{
				amount: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
				reason: new fields.StringField({
					required: true,
					nullable: true,
					initial: null,
					choices: ['notInCombat', 'notACharacter'],
				}),
				source: new fields.StringField({ required: true, nullable: false, initial: '' }),
			},
			{ required: false, nullable: true, initial: null },
		),
		applied: new fields.BooleanField({ required: true, nullable: false, initial: true }),
	});

const keepChoiceRoll = () =>
	new fields.SchemaField({
		total: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
		label: new fields.StringField({ required: false, nullable: false, initial: '' }),
		outcome: new fields.StringField({
			required: true,
			nullable: true,
			initial: null,
			choices: [...KEEP_OUTCOMES],
		}),
	});

/** The Primary Die Bonus rules that added to the card's attack roll, one line each. */
export const primaryDieBonuses = () => ({
	primaryDieBonuses: new fields.ArrayField(
		new fields.SchemaField({
			label: new fields.StringField({ required: true, nullable: false, initial: '' }),
			value: new fields.NumberField({ required: true, nullable: false, initial: 0, integer: true }),
			itemUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
		}),
		{ required: false, nullable: false, initial: [] },
	),
});

/** The kept amount the card's attack used in place of a roll. */
export const keptAmount = () => ({
	keptAmount: new fields.SchemaField(
		{
			label: new fields.StringField({ required: true, nullable: false, initial: '' }),
			amount: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
		},
		{ required: false, nullable: true, initial: null },
	),
});

/** Damage creatures gave back to the one who attacked, one line each. */
export const damageBack = () => ({
	damageBack: new fields.ArrayField(
		new fields.SchemaField({
			id: new fields.StringField({ required: true, nullable: false, initial: '' }),
			label: new fields.StringField({ required: true, nullable: false, initial: '' }),
			actorUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
			attackerUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
			attackerName: new fields.StringField({ required: true, nullable: false, initial: '' }),
			amount: new fields.NumberField({
				required: true,
				nullable: false,
				initial: 0,
				integer: true,
			}),
			dealt: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			woundDoubles: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			doubled: new fields.BooleanField({ required: true, nullable: false, initial: false }),
			effect: new fields.SchemaField(
				{
					itemUuid: new fields.StringField({ required: true, nullable: false }),
					effectId: new fields.StringField({ required: true, nullable: false }),
					name: new fields.StringField({ required: true, nullable: false, initial: '' }),
				},
				{ required: false, nullable: true, initial: null },
			),
			ignoreArmor: new fields.BooleanField({ required: false, nullable: false, initial: true }),
			damageType: new fields.StringField({
				required: false,
				nullable: false,
				blank: true,
				initial: '',
			}),
			key: new fields.StringField({ required: false, nullable: false, blank: true, initial: '' }),
			missed: new fields.BooleanField({ required: false, nullable: false, initial: false }),
			endsEffectUuid: new fields.StringField({
				required: false,
				nullable: false,
				blank: true,
				initial: '',
			}),
		}),
		{ required: false, nullable: false, initial: [] },
	),
});

const resultChange = () =>
	new fields.SchemaField({
		id: new fields.StringField({ required: true, nullable: false, initial: '' }),
		lineId: new fields.StringField({ required: true, nullable: false, initial: '' }),
		entryId: new fields.StringField({ required: true, nullable: false, initial: '' }),
		itemUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
		ruleId: new fields.StringField({ required: true, nullable: false, initial: '' }),
		label: new fields.StringField({ required: true, nullable: false, initial: '' }),
		actorUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
		change: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'succeed',
			choices: [...RESULT_CHANGES],
		}),
		value: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
		stat: new fields.StringField({ required: true, nullable: false, blank: true, initial: '' }),
		retired: new fields.BooleanField({ required: true, nullable: false, initial: false }),
		before: new fields.NumberField({ required: true, nullable: true, initial: null }),
		chargePoolIdentifier: new fields.StringField({
			required: true,
			nullable: false,
			blank: true,
			initial: '',
		}),
		paid: new fields.SchemaField({
			charges: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
			mana: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
			wounds: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
			action: new fields.SchemaField(
				{
					combatId: new fields.StringField({ required: true, nullable: false, initial: '' }),
					combatantId: new fields.StringField({ required: true, nullable: false, initial: '' }),
					amount: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
					now: new fields.BooleanField({ required: true, nullable: false, initial: false }),
				},
				{ required: false, nullable: true, initial: null },
			),
			heroicReaction: new fields.SchemaField(
				{
					combatId: new fields.StringField({ required: true, nullable: false, initial: '' }),
					combatantId: new fields.StringField({ required: true, nullable: false, initial: '' }),
					key: new fields.StringField({ required: true, nullable: false, initial: '' }),
					actionsSpent: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
				},
				{ required: false, nullable: true, initial: null },
			),
			stamp: new fields.SchemaField(
				{
					combatId: new fields.StringField({ required: true, nullable: false, initial: '' }),
					round: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
					combatantId: new fields.StringField({ required: true, nullable: false, initial: '' }),
					turn: new fields.NumberField({
						required: false,
						nullable: true,
						initial: null,
						integer: true,
					}),
				},
				{ required: false, nullable: true, initial: null },
			),
		}),
		automatic: new fields.BooleanField({ required: false, nullable: false, initial: false }),
		targetTokenUuid: new fields.StringField({ required: false, nullable: true, initial: null }),
	});

/** The Change a Result clicks on a check card, in order. A card posted before them has none. */
export const resultChanges = () => ({
	resultChanges: new fields.ArrayField(resultChange(), {
		required: false,
		nullable: false,
		initial: [],
	}),
});

/**
 * The no-damage changes on an attack card, and whether its damage is applied:
 * a change can be taken back only before that.
 */
export const attackResultChanges = () => ({
	...resultChanges(),
	damageApplied: new fields.BooleanField({ required: false, nullable: false, initial: false }),
});

/**
 * The heroes who Defended this attack, and the targets its damage was applied
 * to. A Defend removes the hero's armor from the damage when it is applied, and
 * closes for a target once that target's damage is applied.
 */
export const defends = () => ({
	defends: new fields.ArrayField(
		new fields.SchemaField({
			id: new fields.StringField({ required: true, nullable: false }),
			tokenUuid: new fields.StringField({ required: true, nullable: false }),
			actorUuid: new fields.StringField({ required: true, nullable: false }),
			armor: new fields.NumberField({ required: true, nullable: false, initial: 0, integer: true }),
			armorApplies: new fields.BooleanField({ required: true, nullable: false, initial: true }),
			label: new fields.StringField({ required: false, nullable: false, initial: '' }),
			userId: new fields.StringField({ required: false, nullable: false, initial: '' }),
			combatantId: new fields.StringField({ required: false, nullable: false, initial: '' }),
			actionsSpent: new fields.NumberField({
				required: false,
				nullable: true,
				initial: null,
				integer: true,
			}),
			reactionKeys: new fields.ArrayField(new fields.StringField({ required: true }), {
				required: false,
				nullable: false,
				initial: [],
			}),
			outcome: new fields.StringField({
				required: false,
				nullable: false,
				initial: 'none',
				choices: ['none', 'miss', 'noDamage', 'halve'],
			}),
			armorBonus: new fields.NumberField({
				required: false,
				nullable: false,
				initial: 0,
				integer: true,
			}),
			options: new fields.ArrayField(new fields.ObjectField(), {
				required: false,
				nullable: false,
				initial: [],
			}),
			reminders: new fields.ArrayField(new fields.StringField({ required: true }), {
				required: false,
				nullable: false,
				initial: [],
			}),
			attackerEffects: new fields.ArrayField(
				new fields.SchemaField({
					itemUuid: new fields.StringField({ required: true, nullable: false }),
					effectId: new fields.StringField({ required: true, nullable: false }),
					name: new fields.StringField({ required: true, nullable: false, initial: '' }),
				}),
				{ required: false, nullable: false, initial: [] },
			),
			way: new fields.StringField({
				required: false,
				nullable: false,
				initial: 'action',
				choices: ['action', 'free', 'extra', 'round'],
			}),
		}),
		{ required: false, nullable: false, initial: [] },
	),
	damageAppliedTo: new fields.ArrayField(new fields.StringField({ required: true }), {
		required: false,
		nullable: false,
		initial: [],
	}),
});

export const rerollHistory = () => ({
	rerolls: new fields.ArrayField(rerollRecord(), { required: false, nullable: false, initial: [] }),
	// Roll changes of Modify Reroll rules this card applied; each counts once per card.
	rollChanges: new fields.ArrayField(rollChange(), {
		required: false,
		nullable: false,
		initial: [],
	}),
	discardedCritTriggers: new fields.BooleanField({
		required: false,
		nullable: false,
		initial: false,
	}),
	discardedCritTriggersFired: new fields.BooleanField({
		required: false,
		nullable: false,
		initial: false,
	}),
	pendingKeep: new fields.SchemaField(
		{
			entryId: new fields.StringField({ required: true, nullable: false, initial: '' }),
			chooserUuid: new fields.StringField({ required: true, nullable: false, initial: '' }),
			roll: new fields.ObjectField({ required: true, nullable: false }),
			reroll: rerollRecord(),
			old: keepChoiceRoll(),
			new: keepChoiceRoll(),
			discardedCritTriggers: new fields.BooleanField({
				required: true,
				nullable: false,
				initial: false,
			}),
		},
		{ required: false, nullable: true, initial: null },
	),
});
