import type { HeroCombatState } from './heroSource.ts';
import type { MinionCommand } from './minionCommands.ts';

/** A command can be planned before the summoner is allowed to roll it. */
export function commandRestriction(
	command: MinionCommand,
	combat: { isTurn: boolean; actions: Pick<HeroCombatState['actions'], 'current'> } | null,
) {
	if (!command.turnKey) return 'commandUsed';
	if (!combat && (command.ownTurn || (command.cost ?? 0) > 0)) return 'commandCombat';
	if (command.ownTurn && !combat?.isTurn) return 'commandTurn';
	if ((combat?.actions.current ?? 0) < (command.cost ?? 0)) return 'commandCost';
	return null;
}
