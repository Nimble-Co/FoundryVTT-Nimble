import { SYSTEM_ID } from '#system';

type Data = Record<string, unknown>;

function writeFlags(document: Data) {
	return async (changes: Data) => {
		for (const [path, value] of Object.entries(changes)) {
			foundry.utils.setProperty(document, path, value);
		}
	};
}

/** A hero with one item that has these rules. Updates write the flags, as Foundry does. */
export function heroWithItem(source: {
	name: string;
	type: string;
	rules: Data[];
	rollData?: Data;
}) {
	const item: Data = {
		id: 'item',
		uuid: 'Actor.hero.Item.item',
		name: source.name,
		type: source.type,
		flags: {},
		rules: new Map(source.rules.map((rule, index) => [String(index), { ...rule }])),
	};
	item.update = writeFlags(item);
	const actor: Data = {
		uuid: 'Actor.hero',
		type: 'character',
		system: {},
		items: { contents: [item], get: (id: string) => (id === 'item' ? item : undefined) },
		flags: { [SYSTEM_ID]: {} },
		getDomain: () => new Set<string>(),
		getRollData: () => source.rollData ?? {},
		getFlag: (scope: string, key: string) => (actor.flags as Record<string, Data>)[scope]?.[key],
	};
	actor.update = writeFlags(actor);
	item.actor = actor;
	return { actor: actor as unknown as Actor, item: item as unknown as Item };
}
