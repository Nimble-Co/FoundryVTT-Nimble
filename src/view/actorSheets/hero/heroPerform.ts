import type { NimbleCharacter } from '#documents/actor/character.js';
import type { NimbleMinion } from '#documents/actor/minion.js';
import {
	getCombatantAdditionalActions,
	getCombatantBaseActions,
} from '#documents/combat/combatantSystem.js';
import type { RestManager } from '#managers/RestManager.js';
import { SYSTEM_ID } from '#system';
import type { PromptedInitiativeOptions } from '#types/combat.js';
import { getActorMaxActionBonus } from '#utils/actor/actorHealthState.js';
import { refuseUnusable } from '#utils/actorTransformation/refuseUnusable.js';
import { rollChargeDie } from '#utils/chargePool/chargePoolRoll.js';
import { requestAdvanceCombatTurn } from '#utils/combat/combatTurnActions.js';
import { getActiveCombatant } from '#utils/combat/combatTurnSync.js';
import { initiativeRollLock } from '#utils/combat/initiativeRollLock.js';
import { markTurnUse } from '#utils/combat/perTurnUse.js';
import { queueCombatantMutationWithFreshDocument } from '#utils/combat/queueCombatantMutationWithFreshDocument.js';
import chooseOfferUser from '#utils/companions/chooseOfferUser.js';
import {
	chooseCompanion,
	createCompanion,
	linkCompanion,
	openCompanion,
	placeCompanion,
	removeCompanionToken,
	unlinkCompanion,
} from '#utils/companions/companionActions.js';
import useNearbyOffer from '#utils/companions/useNearbyOffer.js';
import { getDicePoolConsumers } from '#utils/dicePool/dicePoolConsumers.js';
import { rollDieIntoPool, setPoolFaces } from '#utils/dicePool/dicePoolRefill.js';
import { getPools as getDicePools } from '#utils/dicePool/dicePoolSync.js';
import { spendDicePool } from '#utils/dicePool/spendDicePool.js';
import { exportCharacterToJson } from '#utils/documents/exportCharacterToJson.ts';
import { runAssess } from '#utils/heroicActions/assess.js';
import { runMoveAction } from '#utils/heroicActions/move.js';
import { useChatReaction, useOpportunityAttack } from '#utils/heroicActions/reactions.js';
import { strikeUnarmed } from '#utils/heroicActions/unarmedStrike.js';
import localize from '#utils/localize.js';
import { requestPartyCurrency } from '#utils/partyInventory/requestItemTransfer.ts';
import beginSummon from '#utils/summons/beginSummon.js';
import chooseBeastSize from '#utils/summons/chooseBeastSize.js';
import placeNarrativeSummon from '#utils/summons/placeNarrativeSummon.js';
import selectSummonTokens from '#utils/summons/selectSummonTokens.js';
import { endSummon, placePendingSummon } from '#utils/summons/summonCreature.js';
import { summonImageKey } from '#utils/summons/summonImage.js';
import type { SummonDefinition } from '#utils/summons/summonRules.js';
import { openPdfExportDialog } from '#view/dialogs/openPdfExportDialog.ts';
import { setPartyItemQuantity } from '../../../documents/actor/partyInventoryHolder.ts';
import { AUTO_ADD_CHARACTER_TO_COMBAT_ON_INITIATIVE_ROLL_SETTING_KEY } from '../../../settings/initiativeSettings.js';
import { isSheetIntent } from '../shared/sheetIntent.ts';
import { performSheetIntent } from '../shared/sheetPerform.ts';
import { type CommandWindow, chooseMinionAttacks } from './chooseMinionAttacks.ts';
import { commandRestriction } from './commandRestriction.ts';
import { giveCurrency } from './giveCurrency.ts';
import { groupMinionAttacks } from './groupMinionAttacks.ts';
import { combatantOf, mayAddAction } from './heroActions.ts';
import type {
	HeroConfigureTarget,
	HeroIntent,
	HeroPerform,
	HeroSettingsField,
} from './heroIntent.ts';
import { gateOf } from './heroItemState.ts';
import { minionCommands } from './minionCommands.ts';
import { rollCommandGroup } from './rollCommandGroup.ts';
import { transferObject } from './transferObject.ts';

type CombatWithLateJoin = Combat & {
	ensureCharacterCombatantForActorInCurrentScene?: (
		actor: Actor.Implementation,
	) => Promise<Combatant | null>;
};

function configure(actor: NimbleCharacter, target: HeroConfigureTarget): Promise<unknown> {
	switch (target) {
		case 'hitPoints':
			return actor.configureHitPoints();
		case 'hitDice':
			return actor.configureHitDice();
		case 'mana':
			return actor.configureMana();
		case 'movement':
			return actor.configureMovement();
		case 'metadata':
			return actor.editMetadata();
		case 'abilities':
			return actor.configureAbilityScores();
		case 'saves':
			return actor.configureSavingThrows();
		case 'skills':
			return actor.configureSkills();
		case 'damageDefenses':
			return actor.configureDamageDefenses();
		case 'languages':
			return actor.configureLanguageProficiencies();
		case 'armorProficiencies':
			return actor.configureArmorProficiencies();
		case 'weaponProficiencies':
			return actor.configureWeaponProficiencies();
		default: {
			const unknown: never = target;
			throw new Error(`No configure window for ${String(unknown)}`);
		}
	}
}

async function mutateActions(
	actor: NimbleCharacter,
	change: (combatant: Combatant.Implementation) => Record<string, unknown> | null,
): Promise<void> {
	const found = combatantOf(actor.id);
	if (!found?.combatant.id) return;
	await queueCombatantMutationWithFreshDocument({
		combat: found.combat,
		combatantId: found.combatant.id,
		mutation: async (current) => {
			const data = change(current);
			if (data) await current.update(data);
		},
	});
}

const commanding = new WeakMap<NimbleCharacter, CommandWindow>();

async function commandMinions(
	actor: NimbleCharacter,
	intent: { identifier: string; attack: string; tokenId: string },
): Promise<void> {
	const open = commanding.get(actor);
	if (open) {
		open.dialog?.bringToFront();
		return;
	}
	const words = 'NIMBLE.actorSheet.hero.companions';
	const changed = () => ui.notifications?.warn(localize(`${words}.changed`));
	const read = () =>
		minionCommands(actor).find(
			(command) =>
				command.identifier === intent.identifier &&
				command.attack === intent.attack &&
				command.members.some((member) => member.tokenId === intent.tokenId),
		);
	const command = read();
	if (!command) {
		changed();
		return;
	}
	const restriction = (current: typeof command | undefined) => {
		if (!current) return localize(`${words}.changed`);
		const found = combatantOf(actor.id);
		if (found && current.ownTurn && !found.combat.started) return localize(`${words}.commandStart`);
		const reason = commandRestriction(
			current,
			found
				? {
						isTurn:
							found.combat.started === true &&
							getActiveCombatant(found.combat)?.actorId === actor.id,
						actions: getCombatantBaseActions(found.combatant),
					}
				: null,
		);
		return reason ? localize(`${words}.${reason}`) : '';
	};
	const session: CommandWindow = {};
	commanding.set(actor, session);
	try {
		const assignments = !command.grouped
			? null
			: await chooseMinionAttacks(command, () => restriction(read()), session);
		if (assignments && !assignments.length) return;
		const current = read();
		const reason = restriction(current);
		if (reason || !current?.turnKey) {
			ui.notifications?.warn(reason);
			return;
		}
		const { cost, turnKey } = current;
		let spent = false;
		const spend = async () => {
			if (spent) return;
			spent = true;
			if (current.limit !== null) await markTurnUse(actor, turnKey);
			if (cost)
				await mutateActions(actor, (combatant) => ({
					'system.actions.base.current': Math.max(
						0,
						getCombatantBaseActions(combatant).current - cost,
					),
				}));
		};
		if (!assignments) {
			const member = current.members[0];
			selectSummonTokens(actor as never, member.castId);
			const minion = canvas.scene?.tokens.get(member.tokenId)?.actor as NimbleMinion | undefined;
			if (minion?.isOwner && (await minion.activateItem(member.itemId, { fastForward: false })))
				await spend();
			return;
		}
		if (
			current.grouped !== command.grouped ||
			current.formula !== command.formula ||
			current.cost !== command.cost ||
			assignments.some(
				({ tokenId, targetId, sacrifice }) =>
					!current.members.some((member) => member.tokenId === tokenId) ||
					!canvas.scene?.tokens.get(tokenId)?.actor?.isOwner ||
					(targetId && !canvas.tokens?.get(targetId)?.isVisible) ||
					(sacrifice && !current.sacrificeLabel),
			)
		) {
			changed();
			return;
		}
		for (const group of groupMinionAttacks(assignments, current.formula)) {
			if (!(await rollCommandGroup(actor, current, group, spend))) {
				changed();
				return;
			}
		}
	} finally {
		commanding.delete(actor);
	}
}

const initiativeRolling = new WeakSet<NimbleCharacter>();

/** Roll in the viewed combat of this scene (with the auto-add setting), else roll to chat. */
async function rollInitiative(actor: NimbleCharacter): Promise<void> {
	const combat = game.combats?.viewed as CombatWithLateJoin | null | undefined;
	const sceneId = canvas?.scene?.id;
	const inThisScene = !!combat && !!sceneId && combat.scene?.id === sceneId;
	let combatant = inThisScene
		? (combat.combatants.find((entry) => entry.actorId === actor.id) ?? null)
		: null;

	const autoAdd = Boolean(
		game.settings?.get?.(
			SYSTEM_ID as 'core',
			AUTO_ADD_CHARACTER_TO_COMBAT_ON_INITIATIVE_ROLL_SETTING_KEY as 'rollMode',
		),
	);
	if (
		!combatant &&
		autoAdd &&
		inThisScene &&
		combat.ensureCharacterCombatantForActorInCurrentScene
	) {
		combatant = (await combat.ensureCharacterCombatantForActorInCurrentScene(
			actor as unknown as Actor.Implementation,
		)) as typeof combatant;
	}

	if (!combatant) {
		await actor.rollInitiativeToChat();
		return;
	}
	if (initiativeRollLock.hasActiveLock(combatant)) return;
	if (combatant.initiative !== null) {
		ui.notifications?.info(localize('NIMBLE.ui.heroicActions.initiativeAlreadyRolled'));
		return;
	}
	if (!combat || !combatant.id) return;
	try {
		await combat.rollInitiative([combatant.id], {
			promptRollDialog: true,
		} as PromptedInitiativeOptions);
	} catch (_error) {
		ui.notifications?.warn(localize('NIMBLE.ui.heroicActions.noPermissionRollInitiative'));
	}
}

async function spendDice(
	actor: NimbleCharacter,
	intent: Extract<HeroIntent, { kind: 'spendDice' }>,
): Promise<void> {
	const document = actor as unknown as Actor.Implementation;
	if (refuseUnusable(actor, actor.items.get(intent.itemId) ?? null)) return;
	const pool = getDicePools(document).find((entry) => entry.id === intent.poolId);
	if (!pool) return;
	const consumer = getDicePoolConsumers(document, pool).find(
		(entry) => entry.itemId === intent.itemId && entry.ruleId === intent.ruleId,
	);
	if (!consumer) return;
	await spendDicePool({ actor, pool, consumer, selectedIndices: intent.indices });
}

async function endTurn(actor: NimbleCharacter): Promise<void> {
	const found = combatantOf(actor.id);
	if (!found) return;
	try {
		const advanced = await requestAdvanceCombatTurn({ combat: found.combat });
		if (advanced) return;
	} catch (_error) {
		// the warning below says it
	}
	ui.notifications?.warn(localize('NIMBLE.ui.heroicActions.noPermissionEndTurn'));
}

const SETTINGS_FIELDS: Record<HeroSettingsField, string> = {
	bonusSlots: 'system.inventory.bonusSlots',
	woundsBonus: 'system.attributes.wounds.bonus',
	highestUnlockedSpellTier: 'system.resources.highestUnlockedSpellTier',
	initiativeBonuses: 'system.attributes.initiative.bonuses',
};

const NEW_ITEM_NAMES: Record<Extract<HeroIntent, { kind: 'createItem' }>['itemType'], string> = {
	spell: 'NIMBLE.actorSheet.hero.spells.newSpell',
	object: 'NIMBLE.actorSheet.hero.inventory.newObject',
	feature: 'NIMBLE.actorSheet.hero.features.newFeature',
};

/** A stored object that grows must still fit in its container. A container has no count. */
async function setQuantity(
	actor: NimbleCharacter,
	itemId: string,
	value: number,
	party = false,
): Promise<void> {
	if (party) {
		await setPartyItemQuantity(itemId, value);
		return;
	}
	const item = actor.items.get(itemId);
	if (!item || item.type !== 'object') return;
	const system = item.system as { containerId?: string; container?: { enabled?: boolean } };
	if (system.container?.enabled === true) return;
	if (system.containerId) {
		await actor.updateStoredObjectQuantity(itemId, value);
		return;
	}
	await actor.updateItem(itemId, { 'system.quantity': value });
}

/** What `perform` asks of the sheet that it acts for. */
export interface HeroPerformSheet {
	/** an Item drop: on the Inventory into a container (empty = loose); null = anywhere else */
	dropItem(data: Record<string, unknown>, containerId: string | null): Promise<void>;
}

/** The one place where the character sheet acts on Foundry. */
export function createHeroPerform(actor: NimbleCharacter, sheet: HeroPerformSheet): HeroPerform {
	const document = actor as unknown as Actor.Implementation;
	return async (intent: HeroIntent): Promise<void> => {
		if (isSheetIntent(intent)) {
			await performSheetIntent(actor, intent);
			return;
		}
		switch (intent.kind) {
			case 'setWounds':
				await actor.update({ 'system.attributes.wounds.value': intent.value } as Record<
					string,
					unknown
				>);
				return;
			case 'setMana':
				await actor.update({ 'system.resources.mana.current': intent.value } as Record<
					string,
					unknown
				>);
				return;
			case 'setHitDice':
				await actor.updateCurrentHitDice(intent.value);
				return;
			case 'rollHitDice':
				await actor.rollHitDice();
				return;
			case 'editHitDice':
				await actor.editCurrentHitDice();
				return;
			case 'rollPoolCharge':
				await rollChargeDie(document, intent.poolId, { flavor: intent.label });
				return;
			case 'rollIntoDicePool':
				await rollDieIntoPool(document, intent.poolId, { flavor: intent.label });
				return;
			case 'setDiceFaces':
				await setPoolFaces(document, intent.poolId, intent.faces);
				return;
			case 'configure':
				await configure(actor, intent.target);
				return;
			case 'levelUp':
				await actor.triggerLevelUp();
				return;
			case 'revertLevelUp':
				await actor.triggerLevelDown();
				return;
			case 'correctLevels':
				await actor.triggerLevelCorrection();
				return;
			case 'rest':
				await actor.triggerRest({ restType: intent.restType } as RestManager.Data);
				return;
			case 'rollInitiative':
				if (initiativeRolling.has(actor)) return;
				initiativeRolling.add(actor);
				try {
					await rollInitiative(actor);
				} finally {
					initiativeRolling.delete(actor);
				}
				return;
			case 'setActions':
				await mutateActions(actor, () => ({ 'system.actions.base.current': intent.value }));
				return;
			case 'addAction':
				await mutateActions(actor, (combatant) => {
					const base = getCombatantBaseActions(combatant);
					const additional = getCombatantAdditionalActions(combatant);
					const bonus = getActorMaxActionBonus(combatant.actor);
					if (!mayAddAction(base, additional, bonus)) return null;
					return {
						'system.actions.base.additional': additional + 1,
						'system.actions.base.current': base.current + 1,
					};
				});
				return;
			case 'endTurn':
				await endTurn(actor);
				return;
			case 'rollAbilityCheck':
				await actor.rollAbilityCheckToChat(intent.ability);
				return;
			case 'rollSkill':
				await actor.rollSkillCheckToChat(intent.skill);
				return;
			case 'createItem':
				await actor.createItem({
					name: localize(NEW_ITEM_NAMES[intent.itemType]),
					type: intent.itemType,
				} as Item.CreateData);
				return;
			case 'toggleEquip':
				await (
					actor.items.get(intent.itemId) as { toggleEquipment?: () => Promise<unknown> } | undefined
				)?.toggleEquipment?.();
				return;
			case 'setQuantity':
				await setQuantity(actor, intent.itemId, intent.value, intent.party === true);
				return;
			case 'storeIn':
				if (intent.containerId) await actor.storeItemInContainer(intent.itemId, intent.containerId);
				else await actor.removeItemFromContainer(intent.itemId);
				return;
			case 'setDetail':
				await actor.update({ [`system.details.${intent.detail}`]: intent.value } as Record<
					string,
					unknown
				>);
				return;
			case 'setField':
				await actor.update({ [SETTINGS_FIELDS[intent.field]]: intent.value } as Record<
					string,
					unknown
				>);
				return;
			case 'setInspiration':
				await actor.update({ 'system.resources.inspiration': intent.value } as Record<
					string,
					unknown
				>);
				return;
			case 'createCompanion':
				await createCompanion(actor);
				return;
			case 'chooseCompanion':
				await chooseCompanion(actor);
				return;
			case 'linkCompanion':
				await linkCompanion(actor, intent.uuid);
				return;
			case 'unlinkCompanion':
				await unlinkCompanion(actor, intent.uuid);
				return;
			case 'openCompanion':
				await openCompanion(intent.uuid);
				return;
			case 'placeCompanion':
				await placeCompanion(intent.uuid);
				return;
			case 'removeCompanionToken':
				await removeCompanionToken(intent.uuid);
				return;
			case 'chooseOfferUser':
				await chooseOfferUser(intent.itemUuid, intent.name, intent.offerId);
				return;
			case 'useNearbyOffer':
				await useNearbyOffer(actor as never, intent.offerId);
				return;
			case 'editSummonImage': {
				if (!actor.isOwner || !intent.identifier) return;
				const picker = new foundry.applications.apps.FilePicker.implementation({
					type: 'image',
					current: intent.current || undefined,
					callback: async (path) => {
						if (!path || path === intent.current) return;
						await actor.update({
							[`flags.${SYSTEM_ID}.summonImages.${summonImageKey(intent.identifier)}`]: path,
						});
					},
				});
				await picker.browse();
				return;
			}
			case 'dismissSummon': {
				const words = 'NIMBLE.actorSheet.hero.companions';
				const question = localize(`${words}.dismissQuestion`, { name: intent.name });
				const confirmed = await foundry.applications.api.DialogV2.confirm({
					window: { title: localize(`${words}.dismissTitle`) },
					content: `<p>${foundry.utils.escapeHTML(question)}</p>`,
					yes: { label: localize(`${words}.dismiss`) },
					no: { label: localize('NIMBLE.ui.cancel') },
					rejectClose: false,
					modal: true,
				});
				if (confirmed === true) await endSummon(actor as never, intent.summonId);
				return;
			}
			case 'commandMinions':
				await commandMinions(actor, intent);
				return;
			case 'selectSummonTokens':
				selectSummonTokens(actor as never, intent.summonId);
				return;
			case 'confirmCompanionUse':
				await actor.activateItem(intent.itemId, { confirmedShortfalls: intent.shortfalls });
				return;
			case 'useSummonAbility':
				await actor.activateItem(intent.itemId, { summonId: intent.summonId });
				return;
			case 'repeatSummon': {
				const item = actor.items.get(intent.itemId);
				const system = actor.system as typeof actor.system & { summons?: SummonDefinition[] };
				const summon = system.summons?.find((entry) => entry.sourceId === intent.itemId);
				if (!item || !summon || !gateOf(item)?.canRepeatSummon) return;
				const words = 'NIMBLE.actorSheet.hero.companions';
				const question = localize(`${words}.repeatWarning`, { name: summon.source });
				const confirmed = await foundry.applications.api.DialogV2.confirm({
					window: { title: localize(`${words}.repeatTitle`) },
					content: `<p>${foundry.utils.escapeHTML(question)}</p>`,
					yes: { label: localize(`${words}.repeatConfirm`) },
					no: { label: localize('NIMBLE.ui.cancel') },
					rejectClose: false,
					modal: true,
				});
				if (confirmed !== true || !gateOf(item)?.canRepeatSummon) return;
				if (summon.rules.presence === 'none' || summon.rules.presence === 'optional') {
					await beginSummon(actor as never, intent.itemId, { repeat: true });
				} else {
					await actor.activateItem(intent.itemId, {
						free: {
							of: ['uses'],
							spendsAction: true,
							aimed: true,
							reason: { key: `${words}.repeatReason` },
						},
					});
				}
				return;
			}
			case 'beginSummon':
				await beginSummon(actor as never, intent.itemId);
				return;
			case 'chooseBeastSize':
				await chooseBeastSize(actor as never, intent.itemId);
				return;
			case 'placePendingSummon':
				await placePendingSummon(actor as never, intent.summonId);
				return;
			case 'placeSummon':
				await placeNarrativeSummon(actor as never, intent.summonId);
				return;
			case 'dropItem':
				await sheet.dropItem(intent.data, intent.containerId);
				return;
			case 'exportPdf':
				openPdfExportDialog(actor);
				return;
			case 'exportJson':
				try {
					exportCharacterToJson(actor);
					ui.notifications?.info(localize('NIMBLE.jsonExport.success'));
				} catch (error) {
					console.error('Character JSON export failed:', error);
					ui.notifications?.error(localize('NIMBLE.jsonExport.error'));
				}
				return;
			case 'setSpellsBy':
				await actor.setFlag(SYSTEM_ID as 'core', 'spellsBy' as never, intent.value as never);
				return;
			case 'spendDice':
				await spendDice(actor, intent);
				return;
			case 'unarmedStrike':
				await strikeUnarmed(actor);
				return;
			case 'move':
				await runMoveAction(actor);
				return;
			case 'assess':
				await runAssess(actor, { optionId: intent.option, skillKey: intent.skill });
				return;
			case 'reaction':
				await useChatReaction(actor, intent.reaction);
				return;
			case 'opportunityAttack':
				await useOpportunityAttack(actor, intent.weaponId);
				return;
			case 'transferObject':
				await transferObject(actor, intent);
				return;
			case 'setPartyCurrency':
				await requestPartyCurrency(intent.coin, intent.value);
				return;
			case 'giveCurrency':
				await giveCurrency(actor, intent);
				return;
			default: {
				const unknown: never = intent;
				throw new Error(`No perform for ${JSON.stringify(unknown)}`);
			}
		}
	};
}
