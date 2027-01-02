import { commandRestriction } from './commandRestriction.ts';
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
		.map((command) => {
			const { identifier, attack, walk, formula, cost, turnKey, limit } = command;
			const source = actor.items.find((item) => item.id === command.sourceId);
			const name = format(`${words}.commandAttack`, { name: command.name });
			const restriction = commandRestriction(command, combat);
			const reason = restriction ? localize(`${words}.${restriction}`) : '';
			const summary = [
				cost === null
					? format(`${words}.singleAttack`, { reach: String(command.reach), formula })
					: format(`${words}.moveAttack`, {
							walk: String(walk),
							reach: String(command.reach),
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
				summary: reason || summary,
				summaryTone: reason ? 'warn' : undefined,
				description: source ? itemRow(actor, source, context).description : undefined,
				cost: cost === null ? {} : actionCost(cost, context),
				facts: [],
				state: !turnKey ? 'used' : undefined,
				use:
					reason && cost === null
						? { kind: 'blocked', label: name, reason }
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
