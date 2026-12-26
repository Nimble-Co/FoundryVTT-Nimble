import { stepActionsOf } from '#stepKinds/stepActions.js';
import { stepShapeOf } from '#stepKinds/stepShapes.js';
import { SYSTEM_ID } from '#system';
import type { CardEventText } from '#types/cardEvent.d.ts';
import type { EffectNode, HealingNode } from '#types/effectTree.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';
import { APPLIED_EFFECTS_FLAG } from './appliedEffectsFlag.js';
import { ENDED_CONDITIONS_FLAG } from './endConditionsFromCard.js';
import { APPLIED_WOUNDS_FLAG } from './woundFromCard.js';

const WORDS = 'NIMBLE.chat.events.inlineUse';

const SUMMARY_KEYS: { readonly [K in HealingNode['healingType']]: string } = {
	healing: 'healing',
	tempHealing: 'tempHp',
	setHp: 'setHp',
};

interface NamedTarget {
	tokenName?: string;
	amount?: number;
	newHp?: number;
}

interface UseCard {
	system?: {
		targets?: readonly string[];
		activation?: {
			effects?: unknown[];
			acquireTargetsFromTemplate?: boolean;
			template?: { shape?: string | null } | null;
		} | null;
		appliedDamage?: { targets?: NamedTarget[] } | null;
		appliedHealing?: Record<
			string,
			{ healingType?: string; targets?: NamedTarget[]; amount?: number }
		>;
		movementOffers?: Array<{ state?: string; nodeId?: string }>;
	} | null;
	flags?: Record<string, unknown>;
}

type Records = Record<string, Record<string, { actorName?: string; ended?: string[] }>>;

function flagsOf(use: UseCard): Record<string, unknown> {
	return (use.flags?.[SYSTEM_ID] ?? {}) as Record<string, unknown>;
}

function recordsOf(use: UseCard, flag: string): Records {
	return (flagsOf(use)[flag] ?? {}) as Records;
}

function stepsOf(use: UseCard): EffectNode[] {
	return flattenEffectsTree((use.system?.activation?.effects ?? []) as EffectNode[]);
}

/** Temp healing that an Apply Effect step gives: its chip has no button of its own. */
function givenTempHealing(steps: readonly EffectNode[]): Set<string> {
	return new Set(
		steps.flatMap((node) =>
			node.type === 'applyEffect' && node.tempHealingNodeId ? [node.tempHealingNodeId] : [],
		),
	);
}

function areaWaits(use: UseCard): boolean {
	const activation = use.system?.activation;
	if (!activation?.acquireTargetsFromTemplate || !activation.template?.shape) return false;
	return (use.system?.targets?.length ?? 0) < 1;
}

/** Who clicks what: the key of the part a step is in, and the part of the area. */
export interface UseParts {
	partOf(node: EffectNode): string;
	areaPart: string;
}

/** One part for every click, as when one reader clicks them all. */
const ONE_PART: UseParts = { partOf: () => '', areaPart: '' };

interface WaitingPart {
	steps: EffectNode[];
	count: number;
}

/**
 * The parts of the use that wait for a click. A part waits while a step, a move or the area in
 * it waits and no one clicked a step of it. A use can offer steps to choose from, so one click
 * folds its part. The other parts wait on their own.
 */
function waitingParts(use: UseCard, parts: UseParts): WaitingPart[] {
	const all = stepsOf(use);
	const byPart = new Map<
		string,
		{ steps: EffectNode[]; open: number; taken: boolean; area: boolean }
	>();
	const part = (key: string) => {
		let entry = byPart.get(key);
		if (!entry) {
			entry = { steps: [], open: 0, taken: false, area: false };
			byPart.set(key, entry);
		}
		return entry;
	};
	const given = givenTempHealing(all);
	for (const node of all.filter(
		(step) => stepShapeOf(step)?.clickedOnCard(step) && !given.has(step.id),
	)) {
		part(parts.partOf(node)).steps.push(node);
	}
	for (const offer of use.system?.movementOffers ?? []) {
		const node = all.find((step) => step.id === offer.nodeId);
		const entry = part(node ? parts.partOf(node) : parts.areaPart);
		if (offer.state === 'open') entry.open += 1;
		if (offer.state === 'taken') entry.taken = true;
	}
	if (areaWaits(use)) part(parts.areaPart).area = true;
	return [...byPart.values()]
		.filter(
			(entry) =>
				!entry.taken &&
				!entry.steps.some((node) => stepActionsOf(node)?.used?.(use as never, node)),
		)
		.map((entry) => ({
			steps: entry.steps,
			count: entry.steps.length + entry.open + (entry.area ? 1 : 0),
		}))
		.filter((entry) => entry.count > 0);
}

/** Whether a part of the use waits for a click, so its rows stay open. */
export function inlineUseWaits(use: UseCard, parts: UseParts = ONE_PART): boolean {
	return waitingParts(use, parts).length > 0;
}

/** The steps, moves and area of the parts that wait for a click. 0 once the use is done. */
export function inlineUseLeft(use: UseCard, parts: UseParts = ONE_PART): number {
	return waitingParts(use, parts).reduce((sum, entry) => sum + entry.count, 0);
}

/** The steps of the parts that wait for a click, as `inlineUseLeft` counts them. */
export function inlineUseClickSteps(use: UseCard, parts: UseParts = ONE_PART): EffectNode[] {
	return waitingParts(use, parts).flatMap((entry) => entry.steps);
}

/** The name of the item that the use card is of: an unidentified object gives its unidentified name. */
export function useItemName(system: unknown): string {
	const { spellName, name, isIdentified } = (system ?? {}) as {
		spellName?: string;
		name?: string | { public?: string; unidentified?: string } | null;
		isIdentified?: boolean;
	};
	if (spellName) return spellName;
	if (typeof name === 'string') return name;
	return (isIdentified === false && name?.unidentified) || (name?.public ?? '');
}

function summaryParts(use: UseCard, effectName: (uuid: string) => string): CardEventText[] {
	const system = use.system ?? {};
	const parts: CardEventText[] = [];
	for (const target of system.appliedDamage?.targets ?? []) {
		parts.push({
			key: `${WORDS}.damage`,
			data: { amount: target.amount ?? 0, name: target.tokenName ?? '' },
		});
	}
	for (const record of Object.values(system.appliedHealing ?? {})) {
		const setHp = record.healingType === 'setHp';
		const key = SUMMARY_KEYS[record.healingType as HealingNode['healingType']] ?? 'healing';
		for (const target of record.targets ?? []) {
			parts.push({
				key: `${WORDS}.${key}`,
				data: {
					amount: (setHp ? target.newHp : record.amount) ?? 0,
					name: target.tokenName ?? '',
				},
			});
		}
	}
	const applied = (flagsOf(use)[APPLIED_EFFECTS_FLAG] ?? {}) as Record<
		string,
		Array<{ effectUuid?: string; actorName?: string }>
	>;
	for (const entries of Object.values(applied)) {
		for (const entry of entries) {
			const effect = effectName(entry.effectUuid ?? '');
			const name = entry.actorName ?? '';
			parts.push(
				effect
					? { key: `${WORDS}.effect`, data: { effect, name } }
					: { key: `${WORDS}.effectUnnamed`, data: { name } },
			);
		}
	}
	for (const byActor of Object.values(recordsOf(use, APPLIED_WOUNDS_FLAG))) {
		for (const record of Object.values(byActor)) {
			parts.push({ key: `${WORDS}.wounds`, data: { name: record.actorName ?? '' } });
		}
	}
	for (const byActor of Object.values(recordsOf(use, ENDED_CONDITIONS_FLAG))) {
		for (const record of Object.values(byActor)) {
			if ((record.ended?.length ?? 0) < 1) continue;
			parts.push({
				key: `${WORDS}.ended`,
				data: { effects: (record.ended ?? []).join(', '), name: record.actorName ?? '' },
			});
		}
	}
	return parts;
}

const nameOfEffect = (uuid: string) =>
	(uuid ? (fromUuidSync(uuid as never, { strict: false }) as { name?: string } | null) : null)
		?.name ?? '';

/** What the use did, from its card data: the damage, healing, effects, Wounds and ends it gave. */
export function inlineUseSummary(
	use: UseCard,
	{ effectName = nameOfEffect }: { effectName?: (uuid: string) => string } = {},
): CardEventText | null {
	const parts = summaryParts(use, effectName);
	if (parts.length < 1) return null;
	const list = parts.reduce((first, second) => ({ key: `${WORDS}.list`, data: { first, second } }));
	return { key: `${WORDS}.summary`, data: { list } };
}
