import type { TokenPlace } from '../../src/utils/actorTransformation/tokenSize.js';
import type { StandInCreature } from './actorTransformation.js';

const GRID = 100;

type TokenSource = TokenPlace & {
	elevation: number;
	level: string;
	flags: Record<string, Record<string, unknown>>;
	_movementHistory: (TokenPlace & Record<string, unknown>)[];
};

export interface StandInToken {
	id: string;
	_source: TokenSource;
	parent: {
		grid: { isGridless: boolean };
		updateEmbeddedDocuments(type: 'Token', updates: object[], options: object): Promise<unknown>;
	};
	actor: StandInCreature;
	baseActor: StandInCreature;
	getCenterPoint(place: TokenPlace): { x: number; y: number };
	getSnappedPosition(place: TokenPlace): { x: number; y: number };
}

interface TokenUpdate {
	_id: string;
	flags?: TokenSource['flags'];
	_movementHistory?: TokenSource['_movementHistory'];
}

interface UpdateOptions {
	isUndo?: boolean;
	movement?: Record<string, { method?: string; waypoints: Partial<TokenPlace>[] }>;
	[key: string]: unknown;
}

/** Core's own rule: a token of 0.5 stays in one grid space, at one of three places on each axis. */
function snapSmall(value: number): number {
	const eighths = Math.floor(value * 8);
	const rest = ((eighths % 8) + 8) % 8;
	if (rest >= 6) return Math.ceil(eighths / 8);
	if (rest === 5) return Math.floor(eighths / 8) + 0.5;
	return Math.round(eighths / 2) / 4;
}

const snap = (value: number, size: number) =>
	(size === 0.5 ? snapSmall(value / GRID) : Math.round(value / GRID)) * GRID;

/** Changes stored data as core does, also when a flag or all flags of a scope go. */
export function changeSource(source: TokenSource, changes: Partial<TokenSource>): void {
	const { flags, ...rest } = changes;
	Object.assign(source, rest);
	for (const [scope, values] of Object.entries(flags ?? {})) {
		if (values instanceof foundry.data.operators.ForcedDeletion) {
			delete source.flags[scope];
			continue;
		}
		source.flags[scope] = { ...source.flags[scope] };
		for (const [key, value] of Object.entries(values)) {
			if (value instanceof foundry.data.operators.ForcedDeletion) delete source.flags[scope][key];
			else source.flags[scope][key] = structuredClone(value);
		}
	}
}

/** A scene whose tokens have the place, the centre and the updates of core. */
export function standInScene({ gridless = false } = {}) {
	const writes: { updates: TokenUpdate[]; options: UpdateOptions }[] = [];
	const tokens = new Map<string, StandInToken>();

	function makeToken(id: string, source: TokenSource, actor: StandInCreature): StandInToken {
		return {
			id,
			_source: source,
			parent: scene,
			actor,
			baseActor: actor,
			getCenterPoint: ({ x, y, width, height }) => ({
				x: x + (width * GRID) / 2,
				y: y + (height * GRID) / 2,
			}),
			getSnappedPosition: ({ x, y, width, height }) =>
				gridless ? { x, y } : { x: snap(x, width), y: snap(y, height) },
		};
	}

	const scene = {
		id: 'scene1',
		grid: { isGridless: gridless, size: GRID },
		tokens,
		writes,
		updateEmbeddedDocuments: async (_type: 'Token', given: object[], options: object = {}) => {
			const updates = given as TokenUpdate[];
			const { isUndo, movement } = options as UpdateOptions;
			writes.push({ updates, options: options as UpdateOptions });
			await new Promise((answered) => setTimeout(answered));
			for (const { _id, flags, _movementHistory } of updates) {
				const { _source: source } = tokens.get(_id)!;
				changeSource(source, { flags });
				// Core drops a change of the recorded movement from any other update.
				if (_movementHistory && isUndo) source._movementHistory = _movementHistory;
				const { x, y, width, height, depth, shape } = {
					...source,
					...movement?.[_id]?.waypoints.at(-1),
				};
				Object.assign(source, { x, y, width, height, depth, shape });
			}
		},
		/** Puts a token of the actor on this scene. */
		place(actor: StandInCreature, place: Partial<TokenPlace> = {}) {
			const id = `token${tokens.size + 1}`;
			const source: TokenSource = {
				x: 300,
				y: 300,
				width: 1,
				height: 1,
				depth: 1,
				shape: 4,
				elevation: 0,
				level: 'ground',
				flags: {},
				_movementHistory: [],
				...place,
			};
			const token = makeToken(id, source, actor);
			tokens.set(id, token);
			actor.tokens.push(token);
			return token;
		},
	};
	return scene;
}

/** The stored place and size of a token. */
export function placeOf({ _source: { x, y, width, height } }: StandInToken) {
	return { x, y, width, height };
}
