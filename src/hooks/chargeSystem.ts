import { systemHookName } from '#system';
import {
	applyEncounterRecovery,
	applyRestRecovery,
	endTemporaryUsesOfLeavers,
	refillTurnPools,
} from '#utils/chargePool/chargePoolRecover.js';
import { ChargePoolRuleConfig } from '#utils/chargePool/chargePoolRuleConfig.js';
import { isChargePoolFlagUpdate, syncActorPools } from '#utils/chargePool/chargePoolSync.js';
import { isActiveGM } from '#utils/isActiveGM.js';
import { onRuleEvent } from './ruleEvents.js';

type HookFn = (...args: unknown[]) => unknown;
type SupportedRestType = (typeof ChargePoolRuleConfig.restTypes)[number];

type RestContext = {
	restType?: SupportedRestType;
};

function toCharacterActor(actor: unknown): Actor.Implementation | null {
	if (!actor || typeof actor !== 'object') return null;
	const typedActor = actor as Actor.Implementation;
	if (typedActor.type !== 'character') return null;
	return typedActor;
}

function isSupportedRestType(restType: unknown): restType is SupportedRestType {
	return restType === 'safe' || restType === 'field';
}

function toRestContext(context: unknown): RestContext {
	if (!context || typeof context !== 'object') return {};
	const sourceContext = context as Record<string, unknown>;
	if (!isSupportedRestType(sourceContext.restType)) return {};

	return {
		restType: sourceContext.restType,
	};
}

function registerCustomHook(eventName: string, fn: HookFn): void {
	(Hooks.on as (event: string, fn: HookFn) => number)(eventName, fn);
}

async function syncItemActorPools(item: Item.Implementation | null | undefined): Promise<void> {
	if (!item?.actor || item.actor.type !== 'character') return;
	await syncActorPools(item.actor);
}

function registerItemSyncHooks(): void {
	Hooks.on('createItem', (item: Item.Implementation) => {
		void syncItemActorPools(item);
	});

	Hooks.on('updateItem', (item: Item.Implementation, _changes, options) => {
		if (isChargePoolFlagUpdate(options)) return;
		void syncItemActorPools(item);
	});

	Hooks.on('deleteItem', (item: Item.Implementation) => {
		void syncItemActorPools(item);
	});
}

function registerActorSyncHooks(): void {
	Hooks.on('updateActor', (actor: Actor.Implementation, changes, options) => {
		if (isChargePoolFlagUpdate(options)) return;
		if (actor.type !== 'character') return;
		if (foundry.utils.hasProperty(changes, ChargePoolRuleConfig.flagPath)) return;

		void syncActorPools(actor);
	});
}

function registerRestHooks(): void {
	registerCustomHook(systemHookName('restCompleted'), (actor, context) => {
		const characterActor = toCharacterActor(actor);
		if (!characterActor) return;
		const restContext = toRestContext(context);
		if (!restContext.restType) return;

		void applyRestRecovery(characterActor, restContext.restType);
	});
}

function applyEncounterRecoveryToCombatants(
	combat: Combat,
	encounterTrigger: 'encounterStart' | 'encounterEnd',
): void {
	if (!isActiveGM()) return;
	for (const combatant of combat.combatants.contents) {
		const actor = combatant.actor;
		if (!actor || actor.type !== 'character') continue;
		const recovered = applyEncounterRecovery(actor, encounterTrigger);
		void (encounterTrigger === 'encounterStart'
			? recovered.then(() => refillTurnPools(actor))
			: recovered);
	}
}

function registerEncounterHooks(): void {
	Hooks.on('combatStart', () => {
		const combat = game.combat;
		if (!combat) return;
		applyEncounterRecoveryToCombatants(combat, 'encounterStart');
	});

	onRuleEvent('encounterEnd', ({ combat }) => {
		applyEncounterRecoveryToCombatants(combat, 'encounterEnd');
		void endTemporaryUsesOfLeavers(combat);
	});

	Hooks.on('createCombatant', (combatant: Combatant.Implementation) => {
		if (!isActiveGM() || !combatant.combat?.started) return;
		void refillTurnPools(combatant.actor);
	});
}

export default function registerChargeSystemHooks(): void {
	registerItemSyncHooks();
	registerActorSyncHooks();
	registerRestHooks();
	registerEncounterHooks();
}
