import { type FormPart, formIdOf } from './formPart.js';

interface ItemHolder {
	uuid?: string | null;
	items?: { get(id: string): Pick<FormPart, 'flags'> | undefined } | null;
}

/**
 * The Form of the item at `origin`, when that item is on `holder`. An effect that a part of a Form puts
 * on its own creature belongs to that Form and ends with it.
 */
export function formOfOrigin(
	holder: ItemHolder | null | undefined,
	origin: unknown,
): string | null {
	if (!holder?.uuid || typeof origin !== 'string') return null;
	const prefix = `${holder.uuid}.Item.`;
	if (!origin.startsWith(prefix)) return null;
	const item = holder.items?.get(origin.slice(prefix.length).split('.')[0] ?? '');
	return item ? formIdOf(item) : null;
}
