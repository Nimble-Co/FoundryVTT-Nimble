import { currentForm, type FormHolder } from './currentForm.js';
import { type FormPart, formIdOf } from './formPart.js';

interface ItemHolder extends FormHolder {
	uuid?: string | null;
	items?: { get(id: string): Pick<FormPart, 'flags'> | undefined } | null;
}

/** The effect of the Form that is on now, when the item at `origin` gave it. */
function formGivenBy(holder: ItemHolder, origin: string): string | null {
	const form = currentForm(holder);
	if (!form) return null;
	for (const effect of holder.effects ?? []) {
		if (effect.id === form.effectId) {
			return (effect as { origin?: unknown }).origin === origin ? form.effectId : null;
		}
	}
	return null;
}

/**
 * The Form of the item at `origin`, when that item is on `holder`: the Form that the item is a part of,
 * or the Form that it gave. An effect that such an item puts on its own creature belongs to that Form and
 * ends with it. A Form's own effect belongs to no Form.
 */
export function formOfOrigin(
	holder: ItemHolder | null | undefined,
	origin: unknown,
	{ isForm = false }: { isForm?: boolean } = {},
): string | null {
	if (!holder?.uuid || typeof origin !== 'string') return null;
	const prefix = `${holder.uuid}.Item.`;
	if (!origin.startsWith(prefix)) return null;
	const item = holder.items?.get(origin.slice(prefix.length).split('.')[0] ?? '');
	if (!item) return null;
	return formIdOf(item) ?? (isForm ? null : formGivenBy(holder, origin));
}
