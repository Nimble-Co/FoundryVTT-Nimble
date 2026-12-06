import { vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { cardOf, forgetInlineUses, syncInlineUses } from '#utils/chat/inlineUses.js';

type Data = Record<string, any>;

const isPlain = (value: unknown): value is Data =>
	!!value && typeof value === 'object' && !Array.isArray(value) && value.constructor === Object;

const isDeletion = (value: unknown) =>
	value instanceof foundry.data.operators.ForcedDeletion ||
	(value as { constructor?: { name?: string } } | null)?.constructor?.name === 'ForcedDeletion';

/** Dotted keys made into nested objects, at every depth, as Foundry reads an update. */
function expand(data: Data): Data {
	const out: Data = {};
	for (const [key, value] of Object.entries(data)) {
		const parts = key.split('.');
		let target = out;
		for (const part of parts.slice(0, -1)) target = target[part] ??= {};
		const last = parts.at(-1) as string;
		const next = isPlain(value) ? expand(value) : value;
		target[last] = isPlain(next) && isPlain(target[last]) ? merge(target[last], next) : next;
	}
	return out;
}

/**
 * Gives the Foundry mock the `expandObject` of real Foundry, which an Inline Use update calls.
 * Returns the undo.
 */
export function installExpandObject(): () => void {
	const utils = foundry.utils as unknown as Data;
	const before = utils.expandObject;
	utils.expandObject ??= expand;
	return () => {
		utils.expandObject = before;
	};
}

/** An update merged into its data as Foundry does: objects merge, a deletion removes its key. */
function merge(target: Data, change: Data): Data {
	const out: Data = { ...target };
	for (const [key, value] of Object.entries(change)) {
		if (key.startsWith('-=')) {
			delete out[key.slice(2)];
			continue;
		}
		if (isDeletion(value)) {
			delete out[key];
			continue;
		}
		out[key] = isPlain(value) && isPlain(out[key]) ? merge(out[key], value) : value;
	}
	return out;
}

/** A chat message document as card actions use it. */
class FixtureMessage {
	_id = '';
	author: string | null = null;
	flags: Data = {};
	system: Data = {};

	constructor(data: Data) {
		Object.assign(this, data);
	}

	get id() {
		return this._id;
	}

	get reactive() {
		return this;
	}

	get isAuthor() {
		return !!this.author && this.author === game.user?.id;
	}

	canUserModify() {
		return true;
	}

	getFlag(scope: string, key: string) {
		return foundry.utils.getProperty(this.flags?.[scope] ?? {}, key);
	}

	setFlag(scope: string, key: string, value: unknown) {
		return (this as unknown as { update(c: Data): Promise<unknown> }).update({
			[`flags.${scope}.${key}`]: value,
		});
	}

	unsetFlag(scope: string, key: string) {
		const deletion = new foundry.data.operators.ForcedDeletion();
		return (this as unknown as { update(c: Data): Promise<unknown> }).update({
			flags: { [scope]: { [key]: deletion } },
		});
	}
}

export interface InlineUseFixture<Use = any> {
	/** The host card, which stores the use in its flags. */
	host: Data & { id: string; update: ReturnType<typeof vi.fn> };
	/** The Inline Use, as `cardOf` gives it. */
	use: Use;
	/** The stored data of the use on its host card. */
	stored(): Data;
	restore(): void;
}

/**
 * An Inline Use on a host card, as card actions get it: its writes go into the host card, which
 * runs the update hook of the use. Call `restore` after the test.
 */
export function inlineUseFixture<Use = any>(
	source: Data,
	{ useId = 'inlineUse', hostId = 'hostCard', host: hostFields = {} as Data } = {},
): InlineUseFixture<Use> {
	const saved = {
		messages: (game as Data).messages,
		documentClass: (CONFIG as Data).ChatMessage?.documentClass,
	};
	forgetInlineUses();
	const removeExpand = installExpandObject();
	(CONFIG as Data).ChatMessage = { ...(CONFIG as Data).ChatMessage, documentClass: FixtureMessage };
	const host = {
		id: hostId,
		type: 'base',
		whisper: [],
		author: { id: (game as Data).user?.id ?? null, isGM: true },
		timestamp: 1,
		canUserModify: () => true,
		...hostFields,
		flags: {
			...hostFields.flags,
			[SYSTEM_ID]: {
				...hostFields.flags?.[SYSTEM_ID],
				inlineUses: { [useId]: { timestamp: 2, ...source, _id: useId } },
			},
		},
		update: vi.fn(async (changes: Data) => {
			const change = expand(changes);
			host.flags = merge(host.flags, change.flags ?? {});
			syncInlineUses(host as never, { change });
		}),
	};
	(game as Data).messages = {
		get: (id: string) => (id === hostId ? host : undefined),
		get contents() {
			return [host];
		},
	};
	syncInlineUses(host as never, { quiet: true });
	return {
		host,
		use: cardOf(useId) as Use,
		stored: () => host.flags[SYSTEM_ID].inlineUses[useId],
		restore() {
			forgetInlineUses();
			removeExpand();
			(game as Data).messages = saved.messages;
			(CONFIG as Data).ChatMessage.documentClass = saved.documentClass;
		},
	};
}
