import type { RowCostProps } from '#types/components/actorSheets/RowCost.d.ts';
import type { EffectNode } from '#types/effectTree.js';
import { deliveryOfAttack } from '#utils/damage/attackDelivery.js';
import { stepsThatThrowDice, withDiceCountsWorkedOut } from '#utils/damage/firstDiceOf.js';
import { userItemDescription } from '#utils/documents/userItemDescription.js';
import type { SummonPool } from '#utils/summons/activeSummons.js';
import { summonImageOf } from '#utils/summons/summonImage.js';
import { missingSummonOf, summonNeedOf } from '#utils/summons/summonNeeds.js';
import { childListsOf } from '#utils/treeManipulation/stepChildren.js';
import type { RowUses, ViewOption } from '../parts/types.ts';
import type { DragDescriptor } from '../shared/drag.ts';
import {
	activationCost,
	activationOf,
	selectedProperties,
	spellTier,
} from '../shared/itemFields.ts';
import { placeOf } from '../shared/placeOf.ts';
import { firstSentence, plainText } from '../shared/plainText.ts';
import type { PoolRecovery } from '../shared/poolRecovery.ts';
import type { ItemLike } from '../shared/sheetSource.ts';
import type { HeroIntent } from './heroIntent.ts';
import type {
	ChargeGateLike,
	HeroActorLike,
	HeroItemState,
	HeroSheetContext,
} from './heroSource.ts';

const SHARED = 'NIMBLE.actorSheet.shared';
const ACTIONS = 'NIMBLE.actorSheet.hero.actions';

/** A question in a ConfirmBar under the row; Yes sends the intent. */
export interface HeroRowAsk {
	/** the label of the control that asks */
	label: string;
	question: string;
	confirmLabel: string;
	cancelLabel?: string;
	intent: HeroIntent;
}

/** What a click on the row does: act at once, open its choice step, ask first, or nothing, with the reason. */
export type HeroRowUse =
	| { kind: 'act'; label: string; intent: HeroIntent }
	| { kind: 'choose'; label: string }
	| { kind: 'ask'; ask: HeroRowAsk }
	| { kind: 'blocked'; label: string; reason: string };

export interface HeroChoiceOption {
	label: string;
	description?: string;
	intent: HeroIntent;
}

/** One `diceConsumer` of the row: pick dice from its pool, then spend them. */
export interface HeroDiceSpend {
	itemId: string;
	ruleId: string;
	poolId: string;
	label: string;
	faces: { value: number; label: string; disabled: boolean }[];
	/** the most dice that one spend takes; null for no limit */
	cap: number | null;
	spendLabel: string;
	/** the pool has no dice: the note says so, and there is nothing to pick */
	empty: string | null;
}

/** The choices under a row. The selection while the step is open is UI state. */
export type HeroChoiceStep =
	| { kind: 'options'; label: string; lines: string[]; options: HeroChoiceOption[] }
	| {
			kind: 'twoStep';
			label: string;
			backLabel: string;
			options: {
				id: string;
				label: string;
				description: string;
				next: { label: string; options: HeroChoiceOption[] };
			}[];
	  }
	| { kind: 'dice'; label: string; cancelLabel: string; spends: HeroDiceSpend[] };

/** A number that you type: charges left in a pool (edit mode), or an object's count. */
export type HeroRowField =
	| {
			kind: 'uses';
			poolId: string;
			label: string;
			value: number;
			max: number;
			hideMax?: boolean;
			per: string;
	  }
	| { kind: 'quantity'; itemId: string; label: string; value: number; party?: boolean };

/** The edit-mode select that moves an object in or out of a container. */
export interface HeroStoreIn {
	itemId: string;
	label: string;
	/** the id of the container that holds the object; empty for loose */
	value: string;
	options: ViewOption[];
}

export interface HeroRowView {
	/** the item id, or `heroic-<actionId>` for a built-in heroic action */
	id: string;
	name: string;
	img?: string;
	icon?: string;
	tag?: string;
	tagOn?: boolean;
	/** a chip after the name that says what replaces the feature; the row is greyed */
	note?: string;
	summary?: string;
	usePools?: SummonPool[];
	/** Font Awesome class before the summary */
	summaryIcon?: string;
	/** a button at the end of the row: Escape DC 13 */
	escape?: { label: string; ariaLabel: string; intent: HeroIntent };
	/** warn: a risk, for example a container over its capacity */
	summaryTone?: 'act' | 'warn';
	cost: RowCostProps;
	description?: string;
	/** the description as Foundry enriches it (inline rolls, links), in place of the plain text */
	descriptionHtml?: string;
	facts: [string, string][];
	state?: 'active' | 'used' | 'out';
	use: HeroRowUse | null;
	choice: HeroChoiceStep | null;
	/** the pen: open the item window; null = no window */
	edit: HeroIntent | null;
	drag: DragDescriptor | null;
	fields: HeroRowField[];
	/** an item that you can equip: the tag is the toggle */
	equip?: { on: boolean; intent: HeroIntent };
	/** a stored object, under its container */
	indent?: boolean;
	/** the actor cannot use it while transformed: the row goes in the tab's Unusable group */
	unusable?: boolean;
	/** edit mode: where the object is */
	storeIn?: HeroStoreIn;
	/** a drop of an item on the row stores it in this container; empty = loose */
	dropInto?: string;
	/** edit mode: the trash button, which asks first */
	remove?: HeroRowAsk;
	/** move this object, or give it to another character */
	share?: {
		label: string;
		move: { label: string; entries: { id: string; label: string; intent: HeroIntent }[] } | null;
		give: { label: string; entries: { id: string; label: string; intent: HeroIntent }[] } | null;
	};
}

export interface HeroRowGroup {
	id: string;
	label: string;
	note?: string;
	/** the group applies now: the label in the highlight colour */
	now?: boolean;
	/** a line under the rows */
	hint?: string;
	rows: HeroRowView[];
	/** groups under the rows, each with a subheading (the class features of a class) */
	subgroups?: { id: string; label: string; rows: HeroRowView[] }[];
}

export function itemStateOf(context: HeroSheetContext, item: ItemLike): HeroItemState {
	const state = context.itemState[item.id];
	if (state) return state;
	const cost = activationCost(item);
	return {
		actionCost: cost.type === 'action' ? cost.quantity : 0,
		pools: [],
		gate: null,
		active: false,
		diceConsumers: [],
	};
}

export function isWeapon(item: ItemLike): boolean {
	return item.type === 'object' && item.system.objectType === 'weapon';
}

export function isEquipped(item: ItemLike): boolean {
	return item.system.equipped === true;
}

/** A weapon that you can swing: not one with only the range property. */
export function isMeleeWeapon(item: ItemLike): boolean {
	const properties = selectedProperties(item);
	return (
		!properties.includes('range') || properties.includes('reach') || properties.includes('thrown')
	);
}

export function perWord(per: PoolRecovery | null, context: HeroSheetContext): string | undefined {
	return per ? context.localize(`${SHARED}.per.${per}`) : undefined;
}

export function actionWords(count: number, context: HeroSheetContext): string {
	return count === 1
		? context.localize('NIMBLE.actorSheet.parts.rowCost.action')
		: context.format('NIMBLE.actorSheet.parts.rowCost.actions', { count: String(count) });
}

/** The cost of a use in actions, with the cells that this turn cannot pay. */
export function actionCost(count: number, context: HeroSheetContext): RowCostProps {
	if (count === 0) return { free: true };
	const left = context.combat?.actions.current ?? count;
	return { actions: count, actionsSpent: Math.max(0, count - left) };
}

function gateReason(gate: ChargeGateLike, context: HeroSheetContext): string {
	const { format } = context;
	const per = perWord(gate.per, context);
	if (gate.code === 'insufficientCharges') {
		if (per && gate.poolMax === 1) return format(`${SHARED}.reason.usedThis`, { per });
		if (per) return format(`${SHARED}.reason.noUsesUntil`, { per });
		return format(`${SHARED}.reason.notEnough`, { pool: gate.poolLabel });
	}
	if (gate.code === 'usedThisTurn')
		return format(`${SHARED}.reason.usedThis`, { per: context.localize(`${SHARED}.per.turn`) });
	if (gate.code === 'poolMissing')
		return format(`${SHARED}.reason.poolMissing`, { pool: gate.poolLabel });
	return format(`${SHARED}.reason.cannotPay`, { pool: gate.poolLabel });
}

/**
 * The hero as the summon check reads them: it takes the casts off the actor's flag, and the sheet
 * has them resolved already, with the creatures that died taken off the count.
 */
function summonHolder(actor: HeroActorLike) {
	const casts = actor.activeSummons.map(({ id, summonIdentifier, count }) => ({
		id,
		summonIdentifier,
		count,
		tokenIds: [],
	}));
	return { getFlag: () => casts, system: actor.system };
}

type TreeNode = Record<string, unknown>;

/** Every node of an activation effect tree, each child list included, except the lists that `skip` names. */
function effectNodes(nodes: unknown, skip: (context: string) => boolean = () => false): TreeNode[] {
	if (!Array.isArray(nodes)) return [];
	return nodes.flatMap((node: TreeNode) => {
		const branches = childListsOf(node as unknown as EffectNode).filter(
			([context]) => !skip(context),
		);
		return [node, ...branches.flatMap(([, branch]) => effectNodes(branch, skip))];
	});
}

/** Damage that only a crit or a save failed by a degree adds. */
const onlySometimes = (context: string) =>
	context === 'criticalHit' || context.startsWith('failedSaveBy');

function damageNodes(
	item: ItemLike,
	skip?: (context: string) => boolean,
): { formula: string; damageType: string }[] {
	return effectNodes(activationOf(item).effects, skip)
		.filter((node) => node.type === 'damage')
		.map((node) => ({
			formula: typeof node.formula === 'string' ? node.formula : '',
			damageType: typeof node.damageType === 'string' ? node.damageType : '',
		}));
}

export function damageWords(item: ItemLike, context: HeroSheetContext): string[] {
	const types = [
		...new Set(
			damageNodes(item)
				.map((node) => node.damageType)
				.filter(Boolean),
		),
	];
	return types.map((type) =>
		context.format(`${SHARED}.damageType`, { type: context.labels.damageTypes[type] ?? type }),
	);
}

/**
 * The damage formulas with the hero's numbers; the damage that only a crit or a failed save by a
 * degree adds, and a later step that throws no dice, are left off.
 */
function damageFormula(item: ItemLike, context: HeroSheetContext): string {
	const formulas = damageNodes(item, onlySometimes)
		.map((node) => node.formula)
		.filter(Boolean)
		.map((formula) => withDiceCountsWorkedOut(context.formula(formula), {}));
	return stepsThatThrowDice(formulas, (formula) => formula, {}).join(' + ');
}

type Span = { min?: number | null; max?: number | null };

const spanEnd = (span: Span | undefined) => span?.max ?? span?.min ?? 0;

/** "Range 8" or "Reach 2": the range and reach properties first, then the attack type of the targets. */
export function rangeWords(item: ItemLike, context: HeroSheetContext): string {
	const properties = (item.system.properties ?? {}) as { range?: Span; reach?: Span };
	const selected = selectedProperties(item);
	const targets = (activationOf(item).targets ?? {}) as { attackType?: string; distance?: number };
	const words = (key: 'range' | 'reach', distance: number | undefined) =>
		distance === undefined
			? ''
			: context.format(`${SHARED}.${key}`, { distance: String(distance) });
	const spanEndOrNone = (span: Span | undefined) => spanEnd(span) || undefined;
	if (selected.includes('range')) return words('range', spanEndOrNone(properties.range));
	if (selected.includes('reach')) return words('reach', spanEndOrNone(properties.reach));
	if (targets.attackType === 'range') {
		return words('range', targets.distance ?? spanEndOrNone(properties.range));
	}
	if (targets.attackType === 'reach') {
		return words('reach', targets.distance ?? spanEndOrNone(properties.reach));
	}
	return isMonsterMelee(item) ? words('reach', 1) : '';
}

/** A monster attack with no attack type and no area has Reach 1, whoever uses it. */
function isMonsterMelee(item: ItemLike): boolean {
	return (
		item.type === 'monsterFeature' &&
		deliveryOfAttack(activationOf(item), null, item) === 'melee' &&
		damageNodes(item).length > 0
	);
}

/** The trigger of a reaction ("When an ally is hit"), from the cost details. */
function whenWords(item: ItemLike): string {
	const details = (activationOf(item).cost as { details?: unknown } | undefined)?.details;
	return placeOf(item) === 'reaction' && typeof details === 'string' ? details : '';
}

function usesOf(state: HeroItemState, context: HeroSheetContext): RowUses[] {
	return state.pools.map((pool) => ({
		left: pool.current,
		max: pool.max,
		hideMax: pool.hideMax,
		per: perWord(pool.per, context),
		...(pool.hideMax && !pool.per ? { label: pool.label } : {}),
		need: pool.need,
	}));
}

function usesFacts(state: HeroItemState, context: HeroSheetContext): [string, string][] {
	const label = context.localize(`${SHARED}.facts.uses`);
	return state.pools.map((pool) => {
		const per = perWord(pool.per, context);
		const data = { left: String(pool.current), max: String(pool.max) };
		if (pool.hideMax) {
			return [
				pool.label || label,
				per
					? context.format(`${SHARED}.countBack`, { ...data, per })
					: context.format(`${SHARED}.countLeft`, data),
			];
		}
		return [
			label,
			per
				? context.format(`${SHARED}.usesBack`, { ...data, per })
				: context.format(`${SHARED}.usesLeft`, data),
		];
	});
}

function hasMana(actor: HeroActorLike, context: HeroSheetContext): boolean {
	const { mana } = actor.system.resources;
	return context.manaFromInitiative || mana.max > 0 || mana.baseMax > 0;
}

/** The dice pool consumer step of a row. */
function diceStep(
	item: ItemLike,
	state: HeroItemState,
	context: HeroSheetContext,
): HeroChoiceStep | null {
	const { localize, format } = context;
	const spends = state.diceConsumers.flatMap((consumer): HeroDiceSpend[] => {
		const pool = context.dicePools.find((entry) => entry.id === consumer.poolId);
		if (!pool) return [];
		const die = Number.parseInt(pool.dieSize.replace(/^d/, ''), 10) || 0;
		return [
			{
				itemId: item.id,
				ruleId: consumer.ruleId,
				poolId: pool.id,
				label: format(`${ACTIONS}.diceStep`, { label: consumer.label, pool: pool.label }),
				faces: pool.faces.map((value, index) => ({
					value,
					label: format('NIMBLE.actorSheet.hero.meter.dieLabel', {
						label: pool.label,
						number: String(index + 1),
						face: String(value),
					}),
					disabled: consumer.maximize && value >= die,
				})),
				cap: consumer.cap,
				spendLabel: localize(`${ACTIONS}.spend`),
				empty: pool.faces.length
					? null
					: format('NIMBLE.dicePoolTracker.spendRequestEmptyPool', { label: pool.label }),
			},
		];
	});
	if (!spends.length) return null;
	return {
		kind: 'dice',
		label: localize(`${ACTIONS}.pickDice`),
		cancelLabel: localize(`${ACTIONS}.cancel`),
		spends,
	};
}

/** The intent of a dice spend with the dice that the player picked. */
export function spendIntent(spend: HeroDiceSpend, indices: number[]): HeroIntent {
	return {
		kind: 'spendDice',
		itemId: spend.itemId,
		ruleId: spend.ruleId,
		poolId: spend.poolId,
		indices: [...indices].sort((a, b) => a - b),
	};
}

/** The facts first; a feature or object adds the first sentence of its description. */
export function rowLine(facts: string[], sentence: string): string {
	return [facts.join(', '), sentence].filter(Boolean).join(' - ');
}

const WEAPON_PROPERTIES = ['twoHanded', 'light', 'load', 'thrown', 'vicious', 'concentration'];

function weaponPropertyWords(item: ItemLike, context: HeroSheetContext): string[] {
	const selected = selectedProperties(item);
	return WEAPON_PROPERTIES.filter((key) => selected.includes(key)).map((key) =>
		context.localize(`NIMBLE.properties.${key}`),
	);
}

function itemImage(actor: HeroActorLike, item: ItemLike): string | undefined {
	const linked = actor.system.summonNeeds?.find((need) => need.itemId === item.id);
	const identifier =
		linked?.summonIdentifier ??
		actor.system.summons?.find((summon) => summon.sourceId === item.id)?.identifier;
	return (
		(identifier && summonImageOf(actor.flags.summonImages, identifier)) || item.img || undefined
	);
}

/** A row for an item of the hero: a weapon, a feature or a spell. */
export function itemRow(
	actor: HeroActorLike,
	item: ItemLike,
	context: HeroSheetContext,
	options: {
		withTier?: boolean;
		withSpend?: boolean;
		companion?: boolean;
		showChargeCost?: boolean;
	} = {},
): HeroRowView {
	const { localize, format } = context;
	const { withSpend = true } = options;
	const state = itemStateOf(context, item);
	const spell = item.type === 'spell';
	const weapon = isWeapon(item);
	const attack = weapon || item.type === 'monsterFeature';
	const name = item.name;
	const tier = spellTier(item);
	const manaCost = spell && hasMana(actor, context) ? (item.castMana ?? tier) : 0;
	const description = plainText(userItemDescription(item, context.userIsGm));
	const range = rangeWords(item, context);
	const when = whenWords(item);
	const formula = damageFormula(item, context);
	const concentration = spell && selectedProperties(item).includes('concentration');
	const source = item.grantedBy
		? actor.items.find((entry) => entry.id === item.grantedBy)?.name
		: undefined;

	const lead = (
		spell
			? [
					options.withTier
						? tier
							? format('NIMBLE.ui.heroicActions.spellTier', { tier: String(tier) })
							: localize('NIMBLE.ui.heroicActions.cantrip')
						: '',
					when,
					range,
					...damageWords(item, context),
					concentration ? localize(`${SHARED}.concentration`) : '',
					source ? format(`${SHARED}.grantedBy`, { source }) : '',
				]
			: [when, attack ? formula : '', range, ...(weapon ? weaponPropertyWords(item, context) : [])]
	).filter(Boolean);

	const gate = state.gate;
	const missingSummon = missingSummonOf(summonHolder(actor), item.id);
	const reason = missingSummon
		? format('NIMBLE.summons.needs.notInPlay', { source: missingSummon.source })
		: gate
			? gateReason(gate, context)
			: '';

	let use: HeroRowUse | null;
	if (missingSummon) {
		use = null;
	} else if (gate) {
		use = { kind: 'blocked', label: `${name}. ${reason}`, reason };
	} else {
		use = {
			kind: 'act',
			label: format(spell ? `${ACTIONS}.cast` : 'NIMBLE.actorSheet.parts.row.use', { name }),
			intent: { kind: 'activate', itemId: item.id },
		};
	}

	const factsOnly = weapon || ((spell || attack) && lead.length > 0);
	const need = summonNeedOf(actor, item.id);
	const cast =
		need && !missingSummon && !options.companion
			? actor.activeSummons.find((entry) => entry.summonIdentifier === need.summonIdentifier)
			: undefined;
	const rootOptions = (activationOf(item).effects ?? []) as EffectNode[];
	const usePools = cast?.usePools?.filter((pool) =>
		rootOptions.some(
			(node) =>
				!node.parentNode &&
				node.usePool?.source === 'summon' &&
				node.usePool.identifier === pool.identifier,
		),
	);
	const charges = state.pools.flatMap((pool) =>
		options.showChargeCost && pool.sharedCost
			? [
					format(
						pool.sharedCost === 1
							? 'NIMBLE.actorSheet.shared.oneChargeCost'
							: 'NIMBLE.actorSheet.shared.manyChargeCost',
						{
							pool: pool.label,
							count: String(pool.sharedCost),
						},
					),
				]
			: [],
	);
	const shortOnShared =
		charges.length > 0 &&
		gate?.code === 'insufficientCharges' &&
		state.pools.some((pool) => pool.sharedCost && pool.label === gate.poolLabel);
	let summary =
		[shortOnShared ? '' : reason, ...charges].filter(Boolean).join(' · ') ||
		rowLine(lead, factsOnly ? '' : firstSentence(description, name));
	const attackOrHeal =
		rootOptions.length === 2 &&
		rootOptions.some((node) => node.type === 'damage') &&
		rootOptions.some((node) => node.type === 'healing');
	const companionChoice = options.companion && activationOf(item).chooseOne && attackOrHeal;
	if (!reason && companionChoice) summary = range;
	if (!reason && usePools?.length) {
		const last = usePools.find((pool) => pool.dismissWhenEmpty && pool.remaining === 1);
		if (last || attackOrHeal) {
			const action = last
				? localize(`NIMBLE.summons.last.${last.unit ?? 'use'}`)
				: localize('NIMBLE.summons.heals.action');
			summary = [range, action].filter(Boolean).join(' · ');
		}
	}

	const facts: [string, string][] = [];
	const costWords = [
		state.actionCost ? actionWords(state.actionCost, context) : localize(`${SHARED}.free`),
		...charges,
		manaCost ? format(`${SHARED}.mana`, { cost: String(manaCost) }) : '',
	].filter(Boolean);
	if (withSpend) facts.push([localize(`${SHARED}.facts.cost`), costWords.join(', ')]);
	if (when) facts.push([localize(`${SHARED}.facts.when`), when]);
	if (range) facts.push([localize(`${SHARED}.facts.range`), range]);
	if (formula) facts.push([localize(`${SHARED}.facts.damage`), formula]);
	if (withSpend) facts.push(...usesFacts(state, context));

	const mana =
		context.combat || !context.manaFromInitiative ? actor.system.resources.mana.current : 0;
	return {
		id: item.id,
		name: companionChoice ? localize('NIMBLE.summons.heals.action') : name,
		img: itemImage(actor, item),
		tag: state.active ? localize(`${SHARED}.active`) : undefined,
		tagOn: state.active || undefined,
		summary: summary || undefined,
		usePools,
		cost: {
			...actionCost(state.actionCost, context),
			uses: usesOf(state, context),
			pool: manaCost
				? {
						kind: 'mana',
						icon: 'fa-solid fa-droplet',
						amount: manaCost,
						muted: mana < manaCost,
					}
				: undefined,
		},
		description: description || undefined,
		descriptionHtml: context.enrichedDescriptions[item.id],
		facts,
		state: state.active ? 'active' : gate || missingSummon ? 'out' : undefined,
		use,
		choice: missingSummon ? null : diceStep(item, state, context),
		edit: { kind: 'openItem', itemId: item.id },
		drag: { kind: 'item', uuid: item.uuid },
		unusable: item.unusable || undefined,
		remove: {
			label: format(`${SHARED}.deleteName`, { name }),
			question: format(`${SHARED}.deleteQuestion`, { name }),
			confirmLabel: localize(`${SHARED}.delete`),
			intent: { kind: 'deleteItem', itemId: item.id },
		},
		fields: state.pools.map((pool) => ({
			kind: 'uses' as const,
			poolId: pool.id,
			label: format(`${SHARED}.usesOf`, { name, pool: pool.label }),
			value: pool.current,
			max: pool.max,
			hideMax: pool.hideMax,
			per: perWord(pool.per, context) ?? (pool.hideMax ? pool.label : ''),
		})),
	};
}
