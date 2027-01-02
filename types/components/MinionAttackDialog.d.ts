import type GenericDialog from '#documents/dialogs/GenericDialog.svelte.ts';
import type { MinionCommand } from '#view/actorSheets/hero/minionCommands.ts';

export interface MinionAttackDialogProps {
	dialog: Pick<GenericDialog, 'submit' | 'close'>;
	command: MinionCommand;
	restriction: () => string;
}
