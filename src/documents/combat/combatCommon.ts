import type { ActorTransformHolder } from '../../utils/actorTransformation/currentActorTransform.js';
import {
	type UnusableReason,
	unusableReason,
} from '../../utils/actorTransformation/unusableReason.js';
import { getCombatantImage } from '../../utils/combat/combatantImage.js';
import resolveMinionAttackActionCost from '../../utils/combat/resolveMinionAttackActionCost.js';
import { collectRedirectCandidates } from '../../utils/incomingReactions/incomingAttackModifiers.js';
import { getTargetTokenUuid } from '../../utils/tokens/tokenTargetLookup.js';
import {
	getCombatantBaseActionCurrent,
	getCombatantManualSortValue as readCombatantManualSortValue,
} from './combatantSystem.js';
import type {
	ActorWithActivateItem,
	ItemLike,
	MinionGroupAttackResult,
	MinionGroupAttackRollEntry,
	MinionGroupAttackRollOutcome,
	MinionGroupAttackSkippedMember,
} from './combatTypes.js';

export function getCombatantManualSortValue(combatant: Combatant.Implementation): number {
	return readCombatantManualSortValue(combatant);
}

export function getSourceSortValueForDrop(
	source: Combatant.Implementation,
	target: Combatant.Implementation,
	siblings: Combatant.Implementation[],
	sortBefore: boolean,
): number | null {
	const targetIndex = siblings.findIndex((combatant) => combatant.id === target.id);
	if (targetIndex < 0) return null;

	const insertIndex = sortBefore ? targetIndex : targetIndex + 1;
	const previous = insertIndex > 0 ? siblings[insertIndex - 1] : null;
	const next = insertIndex < siblings.length ? siblings[insertIndex] : null;

	if (previous && next) {
		const previousSort = getCombatantManualSortValue(previous);
		const nextSort = getCombatantManualSortValue(next);
		if (previousSort === nextSort) {
			return previousSort + (sortBefore ? -0.5 : 0.5);
		}
		return previousSort + (nextSort - previousSort) / 2;
	}

	if (previous) return getCombatantManualSortValue(previous) + 1;
	if (next) return getCombatantManualSortValue(next) - 1;
	return getCombatantManualSortValue(source);
}

export function logMinionGroupingCombat(
	message: string,
	details: Record<string, unknown> = {},
): void {
	const globals = globalThis as Record<string, unknown>;
	if (globals.NIMBLE_ENABLE_GROUP_LOGS !== true) return;
	if (globals.NIMBLE_DISABLE_GROUP_LOGS === true) return;
	console.info(`[Nimble][MinionGrouping][Combat] ${message}`, details);
}

export function getCombatantCurrentActions(combatant: Combatant.Implementation): number {
	const currentActions = getCombatantBaseActionCurrent(combatant);
	if (!Number.isFinite(currentActions)) return 0;
	return currentActions;
}

export function normalizeUniqueIds(values: Array<string | null | undefined>): string[] {
	return [
		...new Set(
			values
				.map((value) => value?.trim() ?? '')
				.filter((value): value is string => value.length > 0),
		),
	];
}

export function resolveGroupAttackSpeaker(params: {
	attackMembers: Combatant.Implementation[];
	rollEntries: MinionGroupAttackRollEntry[];
}): Combatant.Implementation | undefined {
	const rolledMemberIds = new Set(
		params.rollEntries
			.map((entry) => entry.memberCombatantId)
			.filter((memberId) => memberId.length > 0),
	);
	return (
		params.attackMembers.find((member) => {
			const memberId = member.id ?? '';
			return memberId.length > 0 && rolledMemberIds.has(memberId);
		}) ?? params.attackMembers[0]
	);
}

export function resolveGroupAttackSpeakerAlias(groupLabel: string | null): string {
	const trimmedLabel = groupLabel?.trim() ?? '';
	return trimmedLabel ? `Minion Group ${trimmedLabel.toUpperCase()}` : 'Selected Minions';
}

function resolveGroupAttackSpeakerImage(
	speakerCombatant: Combatant.Implementation | undefined,
): string {
	return (speakerCombatant ? getCombatantImage(speakerCombatant) : null) ?? 'icons/svg/cowled.svg';
}

function resolveGroupAttackSpeakerPermissions(
	speakerCombatant: Combatant.Implementation | undefined,
): number {
	const speakerPermissions = Number(
		(speakerCombatant?.actor as unknown as { permission?: number } | null)?.permission ?? 0,
	);
	return Number.isFinite(speakerPermissions) ? speakerPermissions : 0;
}

function resolveTargetUuids(targetTokenIds: string[]): string[] {
	return targetTokenIds
		.map((targetTokenId) => getTargetTokenUuid(targetTokenId))
		.filter((uuid): uuid is string => typeof uuid === 'string' && uuid.length > 0);
}

function mapGroupAttackRows(rollEntries: MinionGroupAttackRollEntry[]) {
	return rollEntries.map((entry) => ({
		memberCombatantId: entry.memberCombatantId,
		...(entry.memberTokenUuid ? { memberTokenUuid: entry.memberTokenUuid } : {}),
		memberName: entry.memberName,
		memberImage: entry.memberImage,
		actionId: entry.actionId,
		actionName: entry.actionName,
		actionImage: entry.actionImage,
		formula: entry.formula,
		totalDamage: entry.totalDamage,
		isMiss: entry.isMiss,
		roll: entry.rollData,
		primaryDieBonuses: entry.primaryDieBonuses,
		mustAttackLabel: entry.mustAttackLabel,
	}));
}

function mapSkippedGroupAttackMembers(skippedMembers: MinionGroupAttackSkippedMember[]) {
	return skippedMembers.map((member) => ({
		combatantId: member.combatantId,
		reason: member.reason,
	}));
}

/** Interpose is offered against an attack on one target, as on other attack cards. */
function interposeOffersFor(targetUuids: string[], totalDamage: number) {
	if (targetUuids.length !== 1 || totalDamage <= 0) return [];
	const token = (fromUuidSync(targetUuids[0] ?? '') as TokenDocument | null)?.object;
	return token ? collectRedirectCandidates(token as Token.Implementation) : [];
}

export function buildNcsGroupAttackChatData(params: {
	groupLabel: string | null;
	targetTokenIds: string[];
	targetName: string;
	rollEntries: MinionGroupAttackRollEntry[];
	totalDamage: number;
	skippedMembers: MinionGroupAttackSkippedMember[];
	unsupportedWarnings: string[];
	speakerCombatant: Combatant.Implementation | undefined;
	speakerAlias: string;
	speakerToken?: TokenDocument.Implementation;
}): Record<string, unknown> {
	const speakerImage =
		params.speakerToken?.texture.src ?? resolveGroupAttackSpeakerImage(params.speakerCombatant);
	const speakerPermissions =
		params.speakerToken?.actor?.permission ??
		resolveGroupAttackSpeakerPermissions(params.speakerCombatant);
	const targetUuids = resolveTargetUuids(params.targetTokenIds);
	return {
		author: game.user?.id,
		flavor: `${params.speakerAlias} attacks ${params.targetName}`,
		speaker: ChatMessage.getSpeaker({
			actor: params.speakerToken?.actor ?? params.speakerCombatant?.actor,
			token: params.speakerToken ?? params.speakerCombatant?.token,
			alias: params.speakerAlias,
		}),
		style: CONST.CHAT_MESSAGE_STYLES.OTHER,
		sound: CONFIG.sounds.dice,
		system: {
			actorName: params.speakerAlias,
			actorType: params.speakerCombatant?.actor?.type ?? 'minion',
			image: speakerImage,
			permissions: Number.isFinite(speakerPermissions) ? speakerPermissions : 0,
			rollMode: 0,
			targets: targetUuids,
			groupLabel: params.groupLabel ?? '',
			targetName: params.targetName,
			totalDamage: params.totalDamage,
			rows: mapGroupAttackRows(params.rollEntries),
			skippedMembers: mapSkippedGroupAttackMembers(params.skippedMembers),
			unsupportedWarnings: [...params.unsupportedWarnings],
			incomingReactions: interposeOffersFor(targetUuids, params.totalDamage),
		},
		content: '',
		type: 'minionGroupAttack',
	};
}

export function resolveActorItems(actor: ActorWithActivateItem | null): ItemLike[] {
	if (!actor) return [];
	return Array.isArray(actor.items) ? actor.items : (actor.items?.contents ?? []);
}

/** Why a member is left out of a group attack: a code, or the language key of an Unusable reason. */
export type MinionAttackSkipReason =
	| 'noActionSelected'
	| 'noActionsRemaining'
	| 'actorCannotActivate'
	| 'actionNotFound'
	| UnusableReason;

export function resolveMinionAttackSkipReason(params: {
	selectedActionId: string;
	currentActions: number;
	actor: ActorWithActivateItem | null;
	selectedAction: ItemLike | null;
}): MinionAttackSkipReason | null {
	const requiredActions = resolveMinionAttackActionCost(params.selectedAction);
	const checks: Array<{ valid: boolean; reason: MinionAttackSkipReason }> = [
		{ valid: params.selectedActionId.length > 0, reason: 'noActionSelected' },
		{
			valid: Number.isFinite(params.currentActions) && params.currentActions >= requiredActions,
			reason: 'noActionsRemaining',
		},
		{ valid: params.actor !== null, reason: 'actorCannotActivate' },
		{ valid: params.selectedAction !== null, reason: 'actionNotFound' },
	];
	const skipped = checks.find((check) => !check.valid)?.reason ?? null;
	if (skipped || !params.actor || !params.selectedAction) return skipped;
	return unusableReason(params.actor as ActorTransformHolder, params.selectedAction);
}

export function createMinionGroupAttackResult(targetTokenIds: string[]): MinionGroupAttackResult {
	return {
		targetTokenId: targetTokenIds[0] ?? '',
		rolledCombatantIds: [],
		skippedMembers: [],
		unsupportedSelectionWarnings: [],
		endTurnApplied: false,
		totalDamage: 0,
		chatMessageId: null,
	};
}

export function appendMinionAttackRollOutcome(params: {
	rollOutcome: MinionGroupAttackRollOutcome;
	result: MinionGroupAttackResult;
	rollEntries: MinionGroupAttackRollEntry[];
	actionUpdates: Record<string, unknown>[];
	unsupportedWarnings: Set<string>;
}): void {
	if (params.rollOutcome.unsupportedWarning) {
		params.unsupportedWarnings.add(params.rollOutcome.unsupportedWarning);
	}
	if (params.rollOutcome.skippedMember) {
		params.result.skippedMembers.push(params.rollOutcome.skippedMember);
	}
	if (params.rollOutcome.rollEntry) {
		params.rollEntries.push(params.rollOutcome.rollEntry);
		params.result.rolledCombatantIds.push(params.rollOutcome.rollEntry.memberCombatantId);
	}
	if (params.rollOutcome.actionUpdate) {
		params.actionUpdates.push(params.rollOutcome.actionUpdate);
	}
}
