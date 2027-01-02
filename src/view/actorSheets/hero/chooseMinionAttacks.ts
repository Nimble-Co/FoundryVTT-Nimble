import GenericDialog from '#documents/dialogs/GenericDialog.svelte.ts';
import type { MinionAttackDialogProps } from '#types/components/MinionAttackDialog.d.ts';
import localize from '#utils/localize.ts';
import MinionAttackDialog from '#view/dialogs/MinionAttackDialog.svelte';
import type { MinionAssignment } from './groupMinionAttacks.ts';
import type { MinionCommand } from './minionCommands.ts';

export interface CommandWindow {
	dialog?: { bringToFront(): void };
}

export async function chooseMinionAttacks(
	command: MinionCommand,
	restriction: () => string,
	session: CommandWindow,
): Promise<MinionAssignment[]> {
	const width = Math.min(510, window.innerWidth - 16);
	const dialog = new GenericDialog(
		localize('NIMBLE.actorSheet.hero.companions.commandAttack', { name: command.name }),
		MinionAttackDialog as unknown as ConstructorParameters<typeof GenericDialog>[1],
		{ command, restriction } satisfies Omit<MinionAttackDialogProps, 'dialog'>,
		{
			classes: ['nimble-window'],
			icon: 'fa-solid fa-people-group',
			width,
			resizable: false,
			position: {
				left: Math.max(
					8,
					(document.getElementById('sidebar')?.getBoundingClientRect().left || window.innerWidth) -
						width -
						12,
				),
			},
		},
	);
	session.dialog = dialog;
	await dialog.render(true);
	const result = await dialog.promise;
	return Array.isArray(result?.assignments) ? result.assignments : [];
}
