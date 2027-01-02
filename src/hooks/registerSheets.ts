import { SYSTEM_ID } from '#system';
import { NimbleActiveEffect } from '../documents/activeEffect/activeEffect.js';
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
import { NIMBLE_GAME } from '../game.js';
import {
	LEGACY_CONDITION_EFFECT_TYPE,
	NIMBLE_EFFECT_TYPE,
} from '../models/activeEffect/nimbleEffectChoices.js';
import { PARTY_INVENTORY_TYPE } from '../utils/partyInventory/partyInventoryType.js';
import HeroSheet from '../view/actorSheets/hero/HeroSheetApplication.svelte.js';
import MonsterSheet from '../view/actorSheets/monster/MonsterSheetApplication.svelte.js';
import PartyInventorySheet from '../view/actorSheets/partyInventory/PartyInventorySheetApplication.svelte.js';

/** Registers the system sheets. Runs in the init hook, after `init`. */
export default function registerSheets(): void {
	NIMBLE_GAME.applications = {
		BackgroundSheet,
		BoonSheet,
		ClassSheet,
		FeatureSheet,
		ObjectSheet,
		MonsterFeatureSheet,
		PlayerCharacterSheet,
		AncestrySheet,
		AncestryBonusSheet,
		SpellSheet,
		SubclassSheet,
	};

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
			types: ['npc', 'soloMonster', 'minion', 'companion'],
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
