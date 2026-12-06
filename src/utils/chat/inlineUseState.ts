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

function stepWaits(use: UseCard, node: EffectNode): boolean {
	const system = use.system ?? {};
	switch (node.type) {
		case 'damage':
			return (system.appliedDamage?.targets?.length ?? 0) < 1;
		case 'healing':
			return !system.appliedHealing?.[node.id];
		case 'applyEffect':
			if (node.recipient === 'self' && !node.waitsForClick) return false;
			return (appliedRecord(use.flags, node.id)?.length ?? 0) < 1;
		case 'wound':
			return node.recipient !== 'self' && !recordsOf(use, APPLIED_WOUNDS_FLAG)[node.id];
		case 'endConditions':
			return node.recipient !== 'self' && !recordsOf(use, ENDED_CONDITIONS_FLAG)[node.id];
		case 'useItem':
			return node.when === 'button' && !itemStepUsed(use as never, node.id);
		default:
			return false;
	}
}

function areaWaits(use: UseCard): boolean {
	const activation = use.system?.activation;
	if (!activation?.acquireTargetsFromTemplate || !activation.template?.shape) return false;
	return (use.system?.targets?.length ?? 0) < 1;
}

/** A step with a button that the reader clicks, not one the use applied by itself. */
function isClickStep(node: EffectNode): boolean {
	switch (node.type) {
		case 'damage':
		case 'healing':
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

/** Whether the reader already clicked a step: a use can offer steps to choose from. */
function clickedAStep(use: UseCard): boolean {
	if ((use.system?.movementOffers ?? []).some((offer) => offer.state === 'taken')) return true;
	return stepsOf(use).some((node) => isClickStep(node) && !stepWaits(use, node));
}

/**
 * Whether the use waits for a click, so its rows stay open: a step, a move or its area waits, and
 * the reader has not clicked a step yet.
 */
export function inlineUseWaits(use: UseCard): boolean {
	const open = (use.system?.movementOffers ?? []).some((offer) => offer.state === 'open');
	const waits = areaWaits(use) || open || stepsOf(use).some((node) => stepWaits(use, node));
	return waits && !clickedAStep(use);
}

function done(use: UseCard, effectName: (uuid: string) => string): CardEventText[] {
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
	const parts = done(use, effectName);
	if (parts.length < 1) return null;
	const list = parts.reduce((first, second) => ({ key: `${WORDS}.list`, data: { first, second } }));
	return { key: `${WORDS}.summary`, data: { list } };
}
