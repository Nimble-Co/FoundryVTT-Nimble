import type { StepActor, StepItem } from '#types/useItemStep.d.ts';

interface SpellSource {
	type?: string;
	toObject(): Record<string, unknown>;
}

const copies = new WeakSet<object>();

/** The placeholder of a compendium spell that the actor would cast from a copy. Null for another item. */
export function spellCopyRef(ref: {
	identifier: string;
	name: string;
	img: string | null;
	uuid: string | null;
}): StepItem | null {
	if (!ref.uuid) return null;
	const entry = fromUuidSync(ref.uuid as never, { strict: false }) as { type?: string } | null;
	if (entry?.type !== 'spell') return null;
	const { identifier, name, img, uuid } = ref;
	return { id: '', uuid, name, img, type: 'spell', system: { identifier }, copyOf: uuid };
}

/**
 * A copy of the compendium spell, held by the actor but not on it, so its sheet does not change.
 * Null when the spell is gone.
 */
export async function spellCopyOf(actor: StepActor, uuid: string): Promise<StepItem | null> {
	const spell = (await fromUuid(uuid as never)) as SpellSource | null;
	if (spell?.type !== 'spell') return null;
	const data = spell.toObject();
	data._id = foundry.utils.randomID();
	foundry.utils.setProperty(data, '_stats.compendiumSource', uuid);
	const ItemClass = CONFIG.Item.documentClass as unknown as new (
		data: object,
		context: { parent: unknown },
	) => StepItem;
	const copy = new ItemClass(data, { parent: actor });
	copies.add(copy);
	return copy;
}

/** Prepare the use of the item that a step or a free use picked: the actor's own item, or a copy. */
export function prepareStepItemUse(actor: StepActor, item: StepItem, options: object) {
	if (copies.has(item)) return actor.prepareCopyUse?.(item, options) ?? Promise.resolve(null);
	return actor.prepareItemUse?.(item.id, options) ?? Promise.resolve(null);
}
