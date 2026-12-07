/** The drag data of a dropped Item, Actor or Folder, or null when something else was dropped. */
export function droppedData(
	transfer: Pick<DataTransfer, 'getData'> | null | undefined,
	type: 'Item' | 'Actor' | 'Folder',
): Record<string, unknown> | null {
	try {
		const data = JSON.parse(transfer?.getData('text/plain') ?? '') as unknown;
		if (typeof data !== 'object' || data === null) return null;
		return (data as { type?: unknown }).type === type ? (data as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}
