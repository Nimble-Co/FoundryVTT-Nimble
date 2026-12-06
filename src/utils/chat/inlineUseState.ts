import { SYSTEM_ID } from '#system';
import type { CardEventText } from '#types/cardEvent.d.ts';
import type { EffectNode } from '#types/effectTree.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';
import { itemStepUsed } from '#utils/useItemStep/useItemFromCard.js';
import { APPLIED_EFFECTS_FLAG, appliedRecord } from './appliedEffectsFlag.js';
import { ENDED_CONDITIONS_FLAG } from './endConditionsFromCard.js';
import { APPLIED_WOUNDS_FLAG } from './woundFromCard.js';

const WORDS = 'NIMBLE.chat.events.inlineUse';

interface NamedTarget {
	tokenName?: string;
	amount?: number;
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
		movementOffers?: Array<{ state?: string }>;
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

/**
 * A step with a button that the reader clicks, not one the use applied by itself. A save step
 * rolls the saves of the targets.
 */
function isClickStep(node: EffectNode): boolean {
	switch (node.type) {
		case 'damage':
		case 'healing':
		case 'savingThrow':
			return true;
		case 'applyEffect':
			return node.recipient !== 'self' || !!node.waitsForClick;
		case 'wound':
		case 'endConditions':
			return node.recipient !== 'self';
		case 'useItem':
			return node.when === 'button';
		default:
			return false;
	}
}

/** Whether the use card records that the step was used. The saves are on cards of their own. */
function stepUsed(use: UseCard, node: EffectNode): boolean {
	const system = use.system ?? {};
	switch (node.type) {
		case 'damage':
			return (system.appliedDamage?.targets?.length ?? 0) > 0;
		case 'healing':
			return !!system.appliedHealing?.[node.id];
		case 'applyEffect':
			return (appliedRecord(use.flags, node.id)?.length ?? 0) > 0;
		case 'wound':
			return !!recordsOf(use, APPLIED_WOUNDS_FLAG)[node.id];
		case 'endConditions':
			return !!recordsOf(use, ENDED_CONDITIONS_FLAG)[node.id];
		case 'useItem':
			return itemStepUsed(use as never, node.id);
		default:
			return false;
	}
}

function areaWaits(use: UseCard): boolean {
	const activation = use.system?.activation;
	if (!activation?.acquireTargetsFromTemplate || !activation.template?.shape) return false;
	return (use.system?.targets?.length ?? 0) < 1;
}

/**
 * Whether the use waits for a click, so its rows stay open: a step, a move or its area waits, and
 * the reader has not clicked a step yet. A use can offer steps to choose from, so one click folds it.
 */
export function inlineUseWaits(use: UseCard): boolean {
	const offers = use.system?.movementOffers ?? [];
	if (offers.some((offer) => offer.state === 'taken')) return false;
	const clickSteps = stepsOf(use).filter(isClickStep);
	if (clickSteps.some((node) => stepUsed(use, node))) return false;
	return areaWaits(use) || offers.some((offer) => offer.state === 'open') || clickSteps.length > 0;
}

/** The steps, moves and area that wait for a click, until the first click. 0 once the use is done. */
export function inlineUseLeft(use: UseCard): number {
	if (!inlineUseWaits(use)) return 0;
	const openOffers = (use.system?.movementOffers ?? []).filter((offer) => offer.state === 'open');
	const count =
		stepsOf(use).filter(isClickStep).length + openOffers.length + (areaWaits(use) ? 1 : 0);
	return Math.max(1, count);
}

/** The steps that wait for a click until the first click, as `inlineUseLeft` counts them. */
export function inlineUseClickSteps(use: UseCard): EffectNode[] {
	return inlineUseWaits(use) ? stepsOf(use).filter(isClickStep) : [];
}

/** The name of the item that the use card is of. */
export function useItemName(system: unknown): string {
	const { spellName, name } = (system ?? {}) as {
		spellName?: string;
		name?: string | { public?: string };
	};
	return spellName ?? (typeof name === 'string' ? name : name?.public) ?? '';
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
		const key = record.healingType === 'tempHealing' ? 'tempHp' : 'healing';
		for (const target of record.targets ?? []) {
			parts.push({
				key: `${WORDS}.${key}`,
				data: { amount: record.amount ?? 0, name: target.tokenName ?? '' },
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
