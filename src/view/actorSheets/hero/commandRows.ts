import { actionCost, type HeroRowView, itemRow } from './heroRows.ts';
import type { HeroActorLike, HeroSheetContext } from './heroSource.ts';

export function commandRows(
	actor: HeroActorLike,
	context: HeroSheetContext,
	scope?: { castId: string; grouped: boolean } | { group: string },
): HeroRowView[] {
	const { combat, format, localize } = context;
	const words = 'NIMBLE.actorSheet.hero.companions';
	return (actor.minionCommands ?? [])
		.filter((command) => {
			if (!scope) return true;
			if ('group' in scope) return command.identifier === scope.group && command.cost !== null;
			return (
				command.members[0].castId === scope.castId && (!scope.grouped || command.cost === null)
			);
		})
		.filter((command) => combat || command.cost === null)
		.map((command) => {
			const { identifier, attack, walk, formula, cost, turnKey, ownTurn, limit } = command;
			const source = actor.items.find((item) => item.id === command.sourceId);
			const name = format(`${words}.commandAttack`, { name: command.name });
			const reason = !turnKey
				? 'commandUsed'
				: ownTurn && !combat?.isTurn
					? 'commandTurn'
					: cost !== null && (combat?.actions.current ?? 0) < cost
						? 'commandCost'
						: null;
			const summary = [
				cost === null
					? format(`${words}.singleAttack`, { reach: String(command.reach), formula })
					: format(`${words}.moveAttack`, {
							walk: String(walk),
							count: String(command.members.length),
							formula,
							attack: attack.replace(/\.$/, ''),
						}),
				limit != null ? format(`${words}.commandLimit`, { limit: String(limit) }) : '',
			]
				.filter(Boolean)
				.join(' · ');
			return {
				id: `command-${identifier}-${command.members[0].tokenId}-${attack}`,
				name,
				img: command.img,
				summary,
				description: source ? itemRow(actor, source, context).description : undefined,
				cost: cost === null ? {} : actionCost(cost, context),
				facts: [],
				state: !turnKey ? 'used' : undefined,
				use: reason
					? { kind: 'blocked', label: name, reason: localize(`${words}.${reason}`) }
					: {
							kind: 'act',
							label: name,
							intent: {
								kind: 'commandMinions',
								identifier,
								attack,
								tokenId: command.members[0].tokenId,
							},
						},
				choice: null,
				edit: null,
				drag: null,
				fields: [],
			};
		});
}
