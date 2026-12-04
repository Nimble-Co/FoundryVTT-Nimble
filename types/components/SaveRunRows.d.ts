import type { SaveRunRow } from '#view/chat/components/saveRunRows.ts';
import type { SavingThrowNode } from '../effectTree.js';

export interface SaveRunRowsProps {
	node: SavingThrowNode;
	card: {
		id?: string | null;
		flags?: Record<string, unknown>;
		system?: unknown;
		speaker?: unknown;
		isAuthor?: boolean;
		setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
	};
	/** Rolls the next save of the row's creature. */
	rollSave(row: SaveRunRow): void;
}
