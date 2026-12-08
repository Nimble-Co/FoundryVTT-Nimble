import { createSubscriber } from 'svelte/reactivity';
import type { ChangeThisRollRow, RowNeeds } from '#documents/chatMessage/cardRerolls.ts';
import type { NimbleChatMessage } from '#documents/chatMessage.ts';
import type {
	IncomingReactionActorGroup,
	IncomingReactionPicking,
	IncomingReactionPlace,
} from '#types/components/IncomingReactionPrompts.d.ts';
import type { ResultChangeLine } from '#types/components/ResultChangeLines.d.ts';
import type { PrimaryDieBonusLine } from '#types/primaryDieBonus.d.ts';
import type { ResultChange } from '#types/resultChange.d.ts';
import { refuseUnusable, usedItemAt } from '#utils/actorTransformation/refuseUnusable.js';
import { nameOnCard } from '#utils/chat/cardLook.js';
import { mayActHere } from '#utils/chat/cardOperations.js';
import { incomingReactionsOf } from '#utils/chat/reactionRun.js';
import { registerCombatStateHooks } from '#utils/combat/combatState.js';
import { rerollIsUsedByDefend } from '#utils/defend/defendOptions.js';
import { cardTakesDefends } from '#utils/defend/defendRecords.js';
import { docLink, linkedParts } from '#utils/documents/docLink.ts';
import { cannotUseReason } from '#utils/heroicActions/cannotUse.js';
import type { ReactionSpend } from '#utils/incomingReactions/giveBackReactions.js';
import {
	requestIncomingAttackReaction,
	requestResultRemoval,
} from '#utils/incomingReactions/incomingAttackReactions.js';
import {
	type DieOutcome,
	type IncomingReactionEntry,
	type RerollRecord,
	rerollTriggerMatches,
} from '#utils/incomingReactions/incomingReactionEntry.ts';
import { pendingKeepOf, resultRemovalRefusal } from '#utils/rolls/cardRollState.ts';
import { resultChangesOf } from '#utils/rolls/resultChanges.ts';
import type { PickableDie } from '../../../dice/oneDieReroll.ts';
import localize from '../../../utils/localize.js';
import { attackOutcomeTags, cardPrimaryRoll, conditionRollModeTags } from './attackOutcomeTags.ts';
import { createChangeThisRollState } from './ChangeThisRoll.svelte.ts';
import { confirmRerollHeroicReaction } from './confirmRerollHeroicReaction.js';
import { cardHasDamageSection } from './damageGroup.ts';
import { createHeldIncomingReactions } from './heldIncomingReactions.svelte.ts';
import { createIncomingReactionText } from './incomingReactionText.ts';
import { initiativeRowGain } from './initiativeCardText.ts';
import { sortByVerb } from './reactionVerbs.ts';
import { requestPoolSpendOffer } from './requestPoolSpendOffer.ts';
import { rerollAgainRecords, rerollHistoryLines } from './rerollHistoryLines.ts';
import { resultChangeLines, resultSumText } from './resultChangeLines.ts';
import { spendInterpose } from './spendInterpose.ts';

function changesTheRoll(entry: IncomingReactionEntry): boolean {
	return entry.kind === 'reroll';
}

/** Call during component setup: it registers effects. */
export function createIncomingReactionPromptsState(
	message: NimbleChatMessage | undefined,
	getPlace: () => IncomingReactionPlace,
) {
	const held = createHeldIncomingReactions(message);
	let busy = $state(false);
	let picking = $state<IncomingReactionPicking | null>(null);

	const showsHistory = $derived(getPlace() !== 'options');
	// Every row sits at the card's roll. A card with no damage section has only `options`.
	const ownsControl = $derived(getPlace() !== 'options' || !cardHasDamageSection(message));

	// Check cards post with no speaker; their roller is in the card data.
	const speakerUuid = $derived(
		(message?.system as { actorUuid?: string | null } | undefined)?.actorUuid ||
			(message as { speakerActor?: { uuid?: string } | null })?.speakerActor?.uuid ||
			'',
	);
	const storedEntries = $derived(incomingReactionsOf(message?.reactive?.system));
	const rerolls = $derived(
		(message?.reactive?.system as { rerolls?: RerollRecord[] })?.rerolls ?? [],
	);
	const text = createIncomingReactionText(
		(uuid) => nameOnCard(message?.reactive, uuid),
		() => rerolls,
		(entry) => message?.cardRerolls.resultUseOf(entry) ?? null,
		(entry) => {
			const use = entry.use === 'result' ? message?.cardRerolls.resultUseOf(entry) : null;
			return use && message?.reactive ? initiativeRowGain(message.reactive, use) : '';
		},
	);
	const resultChanges = $derived(resultChangesOf(message?.reactive?.system));
	const rollTotal = $derived(Number(message?.reactive?.rolls?.[0]?.total) || 0);
	const cardPrimaryDieBonuses = $derived(
		(message?.reactive?.system as { primaryDieBonuses?: PrimaryDieBonusLine[] })
			?.primaryDieBonuses ?? [],
	);

	// Old cards can still hold the legacy `forceReroll` kind. Nothing resolves a
	// waiting one, and a used one wrote no reroll record, so it keeps its old line.
	// An attack card that takes Defends offers Interpose, and a reroll a Defend
	// option uses, in the Defend window.
	const takesDefends = $derived(cardTakesDefends(message?.reactive?.system));
	const entries = $derived(
		storedEntries.filter(
			(entry) =>
				entry.kind !== 'forceReroll' &&
				(entry.kind !== 'redirectToSelf' || entry.used || !takesDefends) &&
				(entry.kind !== 'reroll' ||
					entry.used ||
					!takesDefends ||
					!rerollIsUsedByDefend(entry.itemUuid)),
		),
	);
	const legacyRerollLines = $derived(
		showsHistory
			? storedEntries
					.filter((entry) => entry.kind === 'forceReroll' && entry.used)
					.map((entry) => ({
						id: entry.id,
						parts: linkedParts('NIMBLE.chat.incomingReactions.rerolledBy', {
							label: entry.label ? docLink(entry.label, entry.itemUuid) : text.actorName(entry),
						}),
					}))
			: [],
	);
	// A spend for damage is a button of its own on the card, not a row.
	const rowEntries = $derived.by(() => {
		if (!ownsControl) return [];
		const rows = entries.filter((entry) => entry.kind !== 'spendPoolForDamage');
		if (getPlace() === 'roll') return rows;
		return rows.filter((entry) => changesTheRoll(entry) === (getPlace() === 'checkRoll'));
	});
	const outcomeView = $derived(
		(message?.reactive?.system ?? {}) as { isCritical?: boolean; isMiss?: boolean },
	);
	const spendOffers = $derived(
		getPlace() === 'roll'
			? entries.filter(
					(entry) =>
						entry.kind === 'spendPoolForDamage' &&
						!entry.used &&
						!held.has(entry.id) &&
						rerollTriggerMatches(entry.outcomeTrigger, outcomeView) &&
						rowStateOf(entry) === 'usable',
				)
			: [],
	);
	/** Why the reacting hero cannot Interpose. */
	function interposeStopped(entry: IncomingReactionEntry): string | null {
		return cannotUseReason(fromUuidSync(entry.actorUuid) as { system?: unknown } | null, [
			'interpose',
		]);
	}

	// The rows that show, and the reason of each that shows but cannot be used now.
	const pendingRows = $derived.by(() => {
		// A click or a Remove can bring a row back or take it away with no new entry.
		void resultChanges;
		const shown: IncomingReactionEntry[] = [];
		const blocked = new Map<string, string>();
		for (const entry of rowEntries) {
			if (entry.used || (held.has(entry.id) && picking?.entry.id !== entry.id)) continue;
			const state = rowStateOf(entry);
			if (state === 'hidden') continue;
			if (state === 'naturalOne') {
				blocked.set(
					entry.id,
					localize('NIMBLE.chat.incomingReactions.changeThisRoll.naturalOneFails'),
				);
			}
			const stopped = entry.kind === 'redirectToSelf' ? interposeStopped(entry) : null;
			if (stopped) blocked.set(entry.id, stopped);
			shown.push(entry);
		}
		return { shown, blocked };
	});
	const pendingGroups = $derived(groupByActor(pendingRows.shown));
	const rowCount = $derived(
		pendingGroups.reduce((total, group) => total + group.entries.length, 0),
	);
	// A used reroll is told by the card's history line, and a used spend by the damage box.
	const usedEntries = $derived(
		getPlace() === 'options'
			? entries.filter(
					(entry) => entry.used && !changesTheRoll(entry) && entry.kind !== 'spendPoolForDamage',
				)
			: [],
	);
	const historyLines = $derived(
		showsHistory
			? rerollHistoryLines({
					records: rerolls,
					speakerUuid,
					rerollAgain: rerollAgainRecords(
						rerolls,
						pendingGroups.flatMap((group) => group.entries),
					),
					documentName: text.documentName,
				})
			: [],
	);
	// Only the GM sees the ally rerolls the scan left out.
	const leftOutEntries = $derived(
		showsHistory && game.user?.isGM
			? storedEntries.filter((entry) => entry.kind === 'reroll' && !entry.used && !!entry.leftOut)
			: [],
	);
	const primaryDieBonuses = $derived(getPlace() === 'roll' ? cardPrimaryDieBonuses : []);
	const keptAmount = $derived(
		getPlace() === 'roll'
			? ((message?.reactive?.system as { keptAmount?: { label: string; amount: number } | null })
					?.keptAmount ?? null)
			: null,
	);
	const primaryRoll = $derived(cardPrimaryRoll(message?.reactive?.system));
	const outcomeTags = $derived.by(() => {
		if (getPlace() === 'roll') return attackOutcomeTags(primaryRoll);
		if (getPlace() === 'checkRoll') {
			return conditionRollModeTags(message?.reactive?.rolls?.[0]);
		}
		return [];
	});
	const pendingKeep = $derived(showsHistory ? pendingKeepOf(message?.reactive?.system) : null);
	const pendingLine = $derived(
		pendingKeep
			? rerollHistoryLines({
					records: [pendingKeep.reroll],
					speakerUuid,
					rerollAgain: new Set(),
					documentName: text.documentName,
				})[0]
			: null,
	);
	// A line tells when Remove keeps an action spent, which a new turn changes.
	const subscribeCombat = createSubscriber(registerCombatStateHooks);
	const resultLines = $derived.by(() => {
		subscribeCombat();
		return getPlace() !== 'options'
			? resultChangeLines({
					changes: resultChanges,
					rollTotal,
					speakerUuid,
					documentName: text.documentName,
					canRemove: canRemoveResult,
				})
			: [];
	});
	const resultSum = $derived(
		getPlace() === 'checkRoll' ? resultSumText(rollTotal, resultChanges) : null,
	);
	const primaryOutcome = $derived.by<DieOutcome>(() => {
		const system = message?.reactive?.system as
			| { isCritical?: boolean; isMiss?: boolean }
			| undefined;
		if (system?.isCritical) return 'crit';
		return system?.isMiss ? 'miss' : null;
	});

	// The picker closes once the picked reroll is on the card, or was refused.
	$effect(() => {
		const current = picking;
		if (!current?.sent) return;
		const stored = storedEntries.find((entry) => entry.id === current.entry.id);
		if (!stored || stored.used || !held.has(current.entry.id)) picking = null;
	});

	// A row can go away by a click, by a new draw, or by another client's update.
	$effect(() => {
		void rowCount;
		void picking;
		void control.open;
		void resultChanges;
		if (ownsControl) control.restoreFocus();
	});

	function rowStateOf(entry: IncomingReactionEntry): ChangeThisRollRow['state'] {
		if (!mayActHere(text.reactingActor(entry))) return 'hidden';
		return message?.cardRerolls.row(entry).state ?? 'hidden';
	}

	/**
	 * The user who can click the row of this change, and the GM. Not while a keep
	 * waits, and no damage stands once the damage is applied.
	 */
	function canRemoveResult(actorUuid: string, change: ResultChange): boolean {
		return !resultRemovalRefusal(message?.reactive?.system, change) && mayActHere(actorUuid);
	}

	async function removeResultLine(line: ResultChangeLine): Promise<void> {
		if (held.has(line.id)) return;
		held.hold(line.id);
		control.expectFocusLoss(line.id);
		try {
			await requestResultRemoval({ messageId: message?.id ?? '', lineId: line.id });
		} catch (error) {
			held.release(line.id);
			console.error('Nimble | Failed to remove a change of a result', error);
			ui.notifications?.error(localize('NIMBLE.chat.incomingReactions.useFailed'));
		}
	}

	/** One group per actor, in the order the card lists them. */
	function groupByActor(list: IncomingReactionEntry[]): IncomingReactionActorGroup[] {
		const groups = new Map<string, IncomingReactionActorGroup>();
		for (const entry of list) {
			let group = groups.get(entry.actorUuid);
			if (!group) {
				// The card's header already names the one who rolled.
				group = {
					actorUuid: entry.actorUuid,
					name: entry.actorUuid === speakerUuid ? '' : text.actorName(entry),
					entries: [],
				};
				groups.set(entry.actorUuid, group);
			}
			group.entries.push(entry);
		}
		return [...groups.values()].map((group) => ({ ...group, entries: sortByVerb(group.entries) }));
	}

	async function useSpendOffer(entry: IncomingReactionEntry): Promise<void> {
		const actor = text.reactingActor(entry);
		if (!actor) return;
		await requestPoolSpendOffer(entry, {
			actor,
			label: text.spendLabel(entry),
			messageId: message?.id ?? '',
			hold: held.hold,
		});
	}

	/** The picker a row with these needs opens, or null when it is sent at once. */
	function pickerOf(
		entry: IncomingReactionEntry,
		needs: RowNeeds | undefined,
	): IncomingReactionPicking | null {
		const base = { entry, rolling: null, sent: false };
		switch (needs?.kind) {
			case 'stat':
				return { ...base, dice: [], stats: needs.stats };
			case 'severalDice':
				return {
					...base,
					dice: needs.dice,
					several: { max: needs.max, manaPerDie: needs.manaPerDie },
				};
			case 'oneDie':
				return needs.dice.length > 1 ? { ...base, dice: needs.dice } : null;
			case 'dieThenValue':
				if (needs.dice.length < 1) return null;
				return {
					...base,
					dice: needs.dice,
					setsValue: true,
					valueDie: needs.dice.length === 1 ? needs.dice[0] : null,
				};
			default:
				return null;
		}
	}

	function opensPicker(entry: IncomingReactionEntry): boolean {
		if (entry.kind !== 'reroll') return false;
		return pickerOf(entry, message?.cardRerolls.row(entry).needs) !== null;
	}

	async function useReroll(entry: IncomingReactionEntry): Promise<void> {
		const needs = message?.cardRerolls.row(entry).needs;
		const opened = pickerOf(entry, needs);
		if (opened) {
			picking = opened;
			return;
		}
		await sendReroll(entry, needs && 'dice' in needs ? (needs.dice[0] ?? null) : null);
	}

	/** Ask for the reroll or change. False when the player said no to the heroic reaction. */
	async function sendReroll(
		entry: IncomingReactionEntry,
		die: PickableDie | null,
		value: number | null = null,
		stat: string | null = null,
		dice: readonly PickableDie[] | null = null,
	): Promise<boolean> {
		const forceHeroicReaction = await confirmRerollHeroicReaction(entry);
		if (forceHeroicReaction === null) return false;

		held.hold(entry.id);
		await requestIncomingAttackReaction({
			messageId: message?.id ?? '',
			entryId: entry.id,
			forceHeroicReaction,
			pick: {
				...(die ? { die: { term: die.term, result: die.result } } : {}),
				...(value === null ? {} : { value }),
				...(stat === null ? {} : { stat }),
				...(dice ? { dice: dice.map(({ term, result }) => ({ term, result })) } : {}),
			},
		});
		return true;
	}

	async function sendPicked(die: PickableDie, value: number | null): Promise<void> {
		const current = picking;
		if (!current || current.rolling || busy) return;
		busy = true;
		try {
			picking = { ...current, rolling: die };
			const sent = await sendReroll(current.entry, die, value);
			picking = sent && picking ? { ...picking, sent: true } : null;
		} catch (error) {
			picking = null;
			console.error('Nimble | Failed to use a chat card reaction', error);
			ui.notifications?.error(localize('NIMBLE.chat.incomingReactions.useFailed'));
		} finally {
			busy = false;
		}
	}

	async function pickDie(die: PickableDie): Promise<void> {
		const current = picking;
		if (current?.setsValue && !current.rolling) {
			picking = { ...current, valueDie: die };
			return;
		}
		await sendPicked(die, null);
	}

	async function pickSeveral(dice: PickableDie[]): Promise<void> {
		const current = picking;
		if (!current || current.rolling || busy || dice.length === 0) return;
		busy = true;
		try {
			picking = { ...current, rolling: dice[0] };
			const sent = await sendReroll(current.entry, null, null, null, dice);
			picking = sent && picking ? { ...picking, sent: true } : null;
		} catch (error) {
			picking = null;
			console.error('Nimble | Failed to use a chat card reaction', error);
			ui.notifications?.error(localize('NIMBLE.chat.incomingReactions.useFailed'));
		} finally {
			busy = false;
		}
	}

	async function pickValue(value: number): Promise<void> {
		const die = picking?.valueDie;
		if (die) await sendPicked(die, value);
	}

	async function pickStat(stat: string): Promise<void> {
		const current = picking;
		if (!current?.stats || current.sent || busy) return;
		busy = true;
		try {
			const sent = await sendReroll(current.entry, null, null, stat);
			picking = sent && picking ? { ...picking, sent: true } : null;
		} catch (error) {
			picking = null;
			console.error('Nimble | Failed to use a chat card reaction', error);
			ui.notifications?.error(localize('NIMBLE.chat.incomingReactions.useFailed'));
		} finally {
			busy = false;
		}
	}

	/** Closes the die picker. Returns the id of the entry it was open for. */
	function cancelPick(): string | null {
		const entryId = picking?.entry.id ?? null;
		picking = null;
		return entryId;
	}

	async function useEntry(entry: IncomingReactionEntry) {
		if (busy || refuseUnusable(null, usedItemAt(entry.itemUuid))) return;
		busy = true;

		try {
			if (entry.kind === 'spendPoolForDamage') {
				await useSpendOffer(entry);
				return;
			}

			if (entry.kind === 'reroll') {
				await useReroll(entry);
				return;
			}

			let spent: ReactionSpend | null = null;
			if (entry.kind === 'redirectToSelf') {
				const used = await spendInterpose(entry);
				if (!used) return;
				spent = used.spent;
			}

			await requestIncomingAttackReaction({
				messageId: message?.id ?? '',
				entryId: entry.id,
				...(spent ? { spent } : {}),
			});
		} catch (error) {
			console.error('Nimble | Failed to use a chat card reaction', error);
			ui.notifications?.error(localize('NIMBLE.chat.incomingReactions.useFailed'));
		} finally {
			busy = false;
		}
	}

	/** The words of a spend button, and its note as the tooltip. */
	function spendButton(entry: IncomingReactionEntry): { label: string; tooltip: string | null } {
		const row = text.row(entry);
		const feature = row.withFeature ? text.featureName(entry) || entry.label : '';
		const label = feature
			? localize('NIMBLE.chat.incomingReactions.changeThisRoll.sentence', {
					verb: row.verb,
					feature,
				})
			: row.verb;
		return {
			label: row.cost
				? localize('NIMBLE.chat.incomingReactions.rerollWithCost', { label, cost: row.cost })
				: label,
			tooltip: row.note || null,
		};
	}

	const control = createChangeThisRollState(message, () => ({
		count: rowCount,
		blockedReason: (entry) => pendingRows.blocked.get(entry.id) ?? '',
		picking,
		opensPicker,
		useEntry,
		pickDie,
		pickSeveral,
		pickValue,
		pickStat,
		cancelPick,
	}));

	return {
		held,
		text,
		control,
		get ownsControl() {
			return ownsControl;
		},
		get busy() {
			return busy;
		},
		get picking() {
			return picking;
		},
		get pendingGroups() {
			return pendingGroups;
		},
		get usedEntries() {
			return usedEntries;
		},
		get spendOffers() {
			return spendOffers;
		},
		spendButton,
		useSpend: useEntry,
		get legacyRerollLines() {
			return legacyRerollLines;
		},
		get primaryDieBonuses() {
			return primaryDieBonuses;
		},
		get keptAmount() {
			return keptAmount;
		},
		get outcomeTags() {
			return outcomeTags;
		},
		get historyLines() {
			return historyLines;
		},
		get leftOutEntries() {
			return leftOutEntries;
		},
		get pendingKeep() {
			return pendingKeep;
		},
		get pendingLine() {
			return pendingLine;
		},
		get primaryOutcome() {
			return primaryOutcome;
		},
		get resultLines() {
			return resultLines;
		},
		get resultSum() {
			return resultSum;
		},
		removeResultLine,
	};
}
