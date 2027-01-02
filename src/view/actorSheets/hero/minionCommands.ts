import type { NimbleCharacter } from '#documents/actor/character.js';
import type { NimbleMinion } from '#documents/actor/minion.js';
import { getPrimaryDamageFormulaFromActivationEffects } from '#utils/activationEffects.js';
import { usedThisTurn } from '#utils/combat/perTurnUse.js';
import { activeSummonsOf } from '#utils/summons/activeSummons.js';
import type { SummonDefinition } from '#utils/summons/summonRules.js';
import type { SummonCommandModifier } from '../../../models/rules/modifySummonCommand.js';

export interface MinionCommand {
	identifier: string;
	sourceId: string;
	name: string;
	img: string;
	attack: string;
	formula: string;
	walk: number;
	grouped: boolean;
	cost: number | null;
	reach: number;
	limit: number | null;
	turnKey: string | null;
	ownTurn: boolean;
	sacrificeLabel?: string;
	summonOnMaxUuid?: string;
	members: { castId: string; tokenId: string; itemId: string }[];
}

/** Each available attack is one command across all living minions of that summon. */
export function minionCommands(actor: NimbleCharacter): MinionCommand[] {
	const scene = canvas?.scene;
	if (!scene) return [];
	const { summons: definitions = [], summonCommandModifiers = [] } = actor.system as {
		summons?: SummonDefinition[];
		summonCommandModifiers?: SummonCommandModifier[];
	};
	const commands = new Map<string, MinionCommand>();
	for (const cast of activeSummonsOf(actor)) {
		if (cast.sceneId !== scene.id || !cast.tokenIds.length) continue;
		const definition = definitions.find((entry) => entry.identifier === cast.summonIdentifier);
		const rules = cast.command ?? definition?.rules;
		if (!rules || rules.controlInCombat === 'gm') continue;
		const identifier = cast.summonIdentifier;
		// Older casts used the presence of a command cost (even zero) to opt in.
		const grouped =
			rules.commandMode == null ? rules.commandCost != null : rules.commandMode === 'group';
		const modifiers = grouped
			? summonCommandModifiers.filter((entry) => entry.summonIdentifier === identifier)
			: [];
		const sourceId = definition?.sourceId ?? '';
		for (const tokenId of cast.tokenIds) {
			const token = scene.tokens.get(tokenId);
			if (token?.actor?.type !== 'minion' || token.combatant?.defeated) continue;
			const minion = token.actor as NimbleMinion;
			if (minion.system.attributes.hp.value <= 0) continue;
			for (const item of minion.items) {
				const system = item.system as {
					subtype?: string;
					activation?: { effects?: unknown; targets?: { distance?: number } };
				};
				if (item.type !== 'monsterFeature' || system.subtype !== 'action' || !item.id) continue;
				const formula = getPrimaryDamageFormulaFromActivationEffects(system.activation?.effects);
				if (!formula) continue;
				const attack = item.name ?? '';
				const key = JSON.stringify([
					identifier,
					attack,
					formula,
					system.activation?.targets?.distance,
					minion.system.attributes.movement.walk,
					rules.commandCost,
					rules.commandsPerTurn,
					rules.turnTiming,
					grouped ? null : tokenId,
				]);
				let command = commands.get(key);
				if (!command) {
					let slot = 0;
					const prefix = `summonCommand:${identifier}:`;
					const limit = rules.commandsPerTurn;
					while (limit != null && slot < limit && usedThisTurn(actor, prefix + slot)) slot++;
					command = {
						identifier,
						sourceId,
						attack,
						formula,
						name: minion.name ?? cast.sourceName,
						img: minion.img ?? '',
						reach: system.activation?.targets?.distance ?? 0,
						walk: minion.system.attributes.movement.walk,
						grouped,
						cost: rules.commandCost,
						limit,
						turnKey: limit != null && slot >= limit ? null : prefix + slot,
						ownTurn: rules.turnTiming === 'summonerTurn',
						members: [],
					};
					for (const modifier of modifiers) {
						command.reach += modifier.reachBonus;
						if (modifier.dieFaces)
							command.formula = command.formula.replace(
								/^(\d*)d\d+$/i,
								(_match, count) => `${count}d${modifier.dieFaces}`,
							);
						if (modifier.sacrificeLabel) command.sacrificeLabel = modifier.sacrificeLabel;
						if (modifier.summonOnMaxUuid) command.summonOnMaxUuid = modifier.summonOnMaxUuid;
					}
					command.reach = Math.max(0, command.reach);
					commands.set(key, command);
				}
				if (!command.members.some((entry) => entry.tokenId === tokenId))
					command.members.push({ castId: cast.id, tokenId, itemId: item.id });
			}
		}
	}
	return [...commands.values()];
}
