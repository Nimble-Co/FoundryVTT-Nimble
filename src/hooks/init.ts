import { SYSTEM_ID } from '#system';
import { registerSpecialStatusEffects } from '../config/registerConditionsConfig.js';
import { NIMBLE } from '../config.js';
import { DamageRoll } from '../dice/DamageRoll.js';
import { NimbleRoll } from '../dice/NimbleRoll.js';
import { registerNimbleDieModifiers } from '../dice/nimbleDieModifiers.js';
import { PrimaryDie } from '../dice/terms/PrimaryDie.js';
import { NimbleActiveEffect } from '../documents/activeEffect/activeEffect.js';
import { registerMultiplyDownChange } from '../documents/activeEffect/multiplyDownChange.js';
import ActorProxy from '../documents/actor/actorProxy.js';
import { trackableAttributes } from '../documents/actor/trackableAttributes.ts';
import { NimbleChatMessage } from '../documents/chatMessage.js';
import { NimbleCombat } from '../documents/combat/combat.svelte.js';
import { NimbleCombatant } from '../documents/combatant/combatant.svelte.js';
import ItemProxy from '../documents/item/itemProxy.js';
import { NimbleScene } from '../documents/scene/scene.js';
import AncestryBonusSheet from '../documents/sheets/AncestryBonusSheet.svelte.js';
import AncestrySheet from '../documents/sheets/AncestrySheet.svelte.js';
import BackgroundSheet from '../documents/sheets/BackgroundSheet.svelte.js';
import BoonSheet from '../documents/sheets/BoonSheet.svelte.js';
import ClassSheet from '../documents/sheets/ClassSheet.svelte.js';
import EffectSheet from '../documents/sheets/EffectSheet.svelte.js';
import FeatureSheet from '../documents/sheets/FeatureSheet.svelte.js';
import MonsterFeatureSheet from '../documents/sheets/MonsterFeatureSheet.svelte.js';
import NPCSheet from '../documents/sheets/NPCSheet.svelte.js';
import ObjectSheet from '../documents/sheets/ObjectSheet.svelte.js';
import PlayerCharacterSheet from '../documents/sheets/PlayerCharacterSheet.svelte.js';
import SpellSheet from '../documents/sheets/SpellSheet.svelte.js';
import SubclassSheet from '../documents/sheets/SubclassSheet.svelte.js';
import { NimbleToken } from '../documents/token/token.js';
import { NimbleTokenDocument } from '../documents/token/tokenDocument.js';
import { NimbleTokenLayer } from '../documents/token/tokenLayer.js';
import { NimbleTokenRuler } from '../documents/token/tokenRuler.js';
import activateEnricherListeners from '../enrichers/activateEnricherListeners.js';
import registerCustomEnrichers from '../enrichers/registerCustomEnrichers.js';
import { NIMBLE_GAME } from '../game.js';
import activeEffectDataModels from '../models/activeEffect/activeEffectDataModels.js';
import {
	LEGACY_CONDITION_EFFECT_TYPE,
	NIMBLE_EFFECT_TYPE,
} from '../models/activeEffect/nimbleEffectChoices.js';
import actorDataModels from '../models/actor/actorDataModels.js';
import chatDataModels from '../models/chat/chatDataModels.js';
import combatantDataModels from '../models/combatant/combatantDataModels.js';
import itemDataModels from '../models/item/itemDataModels.js';
import { configureEffectExpiry } from '../utils/lastsUntil/configureExpiry.js';
import { registerMovementActions } from '../utils/movement/movementActions.js';
import { PARTY_INVENTORY_TYPE } from '../utils/partyInventory/partyInventoryType.js';
import HeroSheet from '../view/actorSheets/hero/HeroSheetApplication.svelte.js';
import MonsterSheet from '../view/actorSheets/monster/MonsterSheetApplication.svelte.js';
import PartyInventorySheet from '../view/actorSheets/partyInventory/PartyInventorySheetApplication.svelte.js';

export default function init() {
	CONFIG.NIMBLE = NIMBLE;
	CONFIG.ActiveEffect.documentClass =
		NimbleActiveEffect as unknown as typeof CONFIG.ActiveEffect.documentClass;
	CONFIG.Actor.documentClass = ActorProxy as typeof CONFIG.Actor.documentClass;
	CONFIG.Combat.documentClass = NimbleCombat as typeof CONFIG.Combat.documentClass;
	CONFIG.Combatant.documentClass =
		NimbleCombatant as unknown as typeof CONFIG.Combatant.documentClass;
	CONFIG.ChatMessage.documentClass =
		NimbleChatMessage as unknown as typeof CONFIG.ChatMessage.documentClass;
	CONFIG.Item.documentClass = ItemProxy as typeof CONFIG.Item.documentClass;
	CONFIG.Scene.documentClass = NimbleScene as typeof CONFIG.Scene.documentClass;
	CONFIG.Token.documentClass = NimbleTokenDocument as typeof CONFIG.Token.documentClass;
	CONFIG.Token.objectClass = NimbleToken as unknown as typeof CONFIG.Token.objectClass;
	CONFIG.Token.rulerClass = NimbleTokenRuler as unknown as typeof CONFIG.Token.rulerClass;
	CONFIG.Canvas.layers.tokens.layerClass =
		NimbleTokenLayer as unknown as typeof CONFIG.Canvas.layers.tokens.layerClass;

	// Add data models. ActiveEffect must MERGE, not replace: V14 registers a core
	// `base` model (foundry.data.ActiveEffectTypeDataModel) that owns the AE V2
	// `changes` schema — wiping it breaks every base-type effect, including all
	// status effects created by Actor#toggleStatusEffect.
	Object.assign(CONFIG.ActiveEffect.dataModels, activeEffectDataModels);
	// Core's create dialog preselects this type.
	(CONFIG.ActiveEffect as { defaultType?: string }).defaultType = NIMBLE_EFFECT_TYPE;
	configureEffectExpiry();
	registerMultiplyDownChange();
	CONFIG.Actor.dataModels = actorDataModels as object as typeof CONFIG.Actor.dataModels;
	CONFIG.ChatMessage.dataModels = chatDataModels as object as typeof CONFIG.ChatMessage.dataModels;
	CONFIG.Combatant.dataModels = combatantDataModels as object as typeof CONFIG.Combatant.dataModels;
	CONFIG.Item.dataModels = itemDataModels as object as typeof CONFIG.Item.dataModels;

	// Add Dice
	CONFIG.Dice.rolls.push(DamageRoll as (typeof CONFIG.Dice.rolls)[number]);
	CONFIG.Dice.rolls.push(NimbleRoll as (typeof CONFIG.Dice.rolls)[number]);
	CONFIG.Dice.types.push(PrimaryDie);
	// A saved roll rebuilds its terms by class name from this map.
	CONFIG.Dice.termTypes.PrimaryDie = PrimaryDie;

	// Override Roll.create so /r formulas with Nimble modifiers route to DamageRoll.
	// Foundry v14's default Roll.create just instantiates CONFIG.Dice.rolls[0] (the
	// base Roll), so Nimble-modifier formulas would never reach DamageRoll without this.
	if (typeof foundry.dice.Roll.create === 'function') {
		const originalRollCreate = foundry.dice.Roll.create.bind(foundry.dice.Roll);
		// @ts-expect-error — override is type-compatible at runtime; static generic signature is not re-expressible
		foundry.dice.Roll.create = (
			formula: string,
			data?: Record<string, unknown>,
			options?: Record<string, unknown>,
		) => {
			if (DamageRoll.matches(formula)) {
				return new DamageRoll(
					formula,
					(data ?? {}) as DamageRoll.Data,
					options as unknown as DamageRoll.Options,
				);
			}
			return originalRollCreate(formula, data, options);
		};
	}

	// Register Nimble custom Die modifiers (khn / kln — leftmost-on-tie keep).
	registerNimbleDieModifiers();

	registerSpecialStatusEffects();

	// Movement actions must exist before Foundry freezes CONFIG.Token.movement.actions in setup.
	registerMovementActions();

	// Adds Scene data
	CONFIG.Actor.trackableAttributes = trackableAttributes;

	game.nimble = NIMBLE_GAME;

	// Set tooltips to animate faster
	foundry.helpers.interaction.TooltipManager.implementation.TOOLTIP_ACTIVATION_MS = 100;

	registerCustomEnrichers();
	activateEnricherListeners();

	// Sheet registration types
	type ActorSheetConstructor = Parameters<
		typeof foundry.documents.collections.Actors.registerSheet
	>[1];
	type ItemSheetConstructor = Parameters<
		typeof foundry.documents.collections.Items.registerSheet
	>[1];

	// Sheet registration
	foundry.documents.collections.Actors.unregisterSheet('core', foundry.appv1.sheets.ActorSheet);

	foundry.documents.collections.Actors.registerSheet(
		SYSTEM_ID,
		NPCSheet as unknown as ActorSheetConstructor,
		{
			types: ['npc'],
			makeDefault: false,
			label: 'NIMBLE.sheets.npc',
		},
	);

	foundry.documents.collections.Actors.registerSheet(
		SYSTEM_ID,
		PlayerCharacterSheet as unknown as ActorSheetConstructor,
		{
			types: ['character'],
			makeDefault: false,
			label: 'NIMBLE.sheets.playerCharacter',
		},
	);

	foundry.documents.collections.Actors.registerSheet(
		SYSTEM_ID,
		HeroSheet as unknown as ActorSheetConstructor,
		{
			types: ['character'],
			makeDefault: true,
			label: 'NIMBLE.sheets.hero',
		},
	);

	foundry.documents.collections.Actors.registerSheet(
		SYSTEM_ID,
		NPCSheet as unknown as ActorSheetConstructor,
		{
			types: ['soloMonster'],
			makeDefault: false,
			label: 'NIMBLE.sheets.npc',
		},
	);

	foundry.documents.collections.Actors.registerSheet(
		SYSTEM_ID,
		NPCSheet as unknown as ActorSheetConstructor,
		{
			types: ['minion'],
			makeDefault: false,
			label: 'NIMBLE.sheets.npc',
		},
	);

	foundry.documents.collections.Actors.registerSheet(
		SYSTEM_ID,
		MonsterSheet as unknown as ActorSheetConstructor,
		{
			types: ['npc', 'soloMonster', 'minion'],
			makeDefault: true,
			label: 'NIMBLE.sheets.monster',
		},
	);

	foundry.documents.collections.Actors.registerSheet(
		SYSTEM_ID,
		PartyInventorySheet as unknown as ActorSheetConstructor,
		{
			types: [PARTY_INVENTORY_TYPE],
			makeDefault: true,
			label: 'NIMBLE.sheets.partyInventory',
		},
	);

	foundry.documents.collections.Items.unregisterSheet('core', foundry.appv1.sheets.ItemSheet);

	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		BackgroundSheet as unknown as ItemSheetConstructor,
		{
			types: ['background'],
			makeDefault: true,
			label: 'NIMBLE.sheets.background',
		},
	);

	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		BoonSheet as unknown as ItemSheetConstructor,
		{
			types: ['boon'],
			makeDefault: true,
			label: 'NIMBLE.sheets.boon',
		},
	);
	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		ClassSheet as unknown as ItemSheetConstructor,
		{
			types: ['class'],
			makeDefault: true,
			label: 'NIMBLE.sheets.class',
		},
	);

	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		FeatureSheet as unknown as ItemSheetConstructor,
		{
			types: ['feature'],
			makeDefault: true,
			label: 'NIMBLE.sheets.feature',
		},
	);

	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		MonsterFeatureSheet as unknown as ItemSheetConstructor,
		{
			types: ['monsterFeature'],
			makeDefault: true,
			label: 'NIMBLE.sheets.monsterFeature',
		},
	);

	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		ObjectSheet as unknown as ItemSheetConstructor,
		{
			types: ['object'],
			makeDefault: true,
			label: 'NIMBLE.sheets.object',
		},
	);

	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		AncestrySheet as unknown as ItemSheetConstructor,
		{
			types: ['ancestry'],
			makeDefault: true,
			label: 'NIMBLE.sheets.ancestry',
		},
	);

	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		AncestryBonusSheet as unknown as ItemSheetConstructor,
		{
			types: ['ancestryBonus'],
			makeDefault: true,
			label: 'NIMBLE.sheets.ancestryBonus',
		},
	);

	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		SpellSheet as unknown as ItemSheetConstructor,
		{
			types: ['spell'],
			makeDefault: true,
			label: 'NIMBLE.sheets.spell',
		},
	);

	foundry.documents.collections.Items.registerSheet(
		SYSTEM_ID,
		SubclassSheet as unknown as ItemSheetConstructor,
		{
			types: ['subclass'],
			makeDefault: true,
			label: 'NIMBLE.sheets.subclass',
		},
	);

	foundry.applications.apps?.DocumentSheetConfig?.registerSheet(
		NimbleActiveEffect as unknown as typeof ActiveEffect,
		SYSTEM_ID,
		EffectSheet as unknown as foundry.applications.api.DocumentSheetV2.AnyConstructor,
		{
			types: [NIMBLE_EFFECT_TYPE, LEGACY_CONDITION_EFFECT_TYPE],
			makeDefault: true,
			label: 'NIMBLE.sheets.effect',
		},
	);
}
