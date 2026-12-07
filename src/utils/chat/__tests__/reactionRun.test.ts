import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IncomingReactionEntry } from '#utils/incomingReactions/incomingReactionEntry.js';

type ReactionRunModule = typeof import('../reactionRun.js');

type TestUser = { id: string; isGM: boolean };
type Globals = {
	game: { user: TestUser | null; users: { get: (id: string) => TestUser | undefined } };
};

const GM: TestUser = { id: 'gm-user', isGM: true };
const OWNER: TestUser = { id: 'owner', isGM: false };
const STRANGER: TestUser = { id: 'stranger', isGM: false };
const ACTOR = 'Actor.hero';
const ITEM = 'Item.shield';

const rejectCardRequest = vi.fn();
let module: ReactionRunModule;

function globals(): Globals {
	return globalThis as unknown as Globals;
}

function entry(extra: Partial<IncomingReactionEntry> = {}): IncomingReactionEntry {
	return {
		id: 'entry-1',
		kind: 'reroll',
		source: 'rule',
		actorUuid: ACTOR,
		tokenUuid: null,
		targetTokenUuid: null,
		side: 'roller',
		label: 'Lucky',
		ruleId: 'rule-1',
		itemUuid: ITEM,
		used: false,
		outcomeTrigger: 'always',
		...extra,
	};
}

function world(rule: { id: string; disabled: boolean } = { id: 'rule-1', disabled: false }) {
	const actor = {
		testUserPermission: (user: TestUser) => user.id === OWNER.id,
	};
	const item = { actor: {}, rules: new Map([[rule.id, rule]]) };
	vi.stubGlobal(
		'fromUuidSync',
		vi.fn((uuid: string) => ({ [ACTOR]: actor, [ITEM]: item })[uuid] ?? null),
	);
}

function deferred() {
	let resolve = () => {};
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
	vi.unstubAllGlobals();
	vi.resetModules();
	rejectCardRequest.mockReset();
	const users = [GM, OWNER, STRANGER];
	globals().game.user = GM;
	globals().game.users = { get: (id) => users.find((user) => user.id === id) };
	world();
	vi.doMock('#utils/chat/cardOperations.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		rejectCardRequest,
	}));
	module = await import('../reactionRun.js');
});

describe('runReaction', () => {
	it('runs the work on the GM client and gives its result', async () => {
		const result = await module.runReaction({
			messageId: 'card-1',
			requester: { userId: GM.id, viaSocket: false },
			lockKey: null,
			work: async () => 'done',
		});

		expect(result).toBe('done');
	});

	it('does nothing on a client that is not a GM', async () => {
		globals().game.user = OWNER;
		const work = vi.fn(async () => 'done');

		const result = await module.runReaction({
			messageId: 'card-1',
			requester: { userId: OWNER.id, viaSocket: false },
			lockKey: null,
			work,
		});

		expect(result).toBeUndefined();
		expect(work).not.toHaveBeenCalled();
	});

	it('drops a request whose lock key is in flight, and takes the next one after', async () => {
		const first = deferred();
		const work = vi.fn(() => first.promise);
		const run = () =>
			module.runReaction({
				messageId: 'card-1',
				requester: { userId: GM.id, viaSocket: false },
				lockKey: 'entry-1',
				work,
			});

		const running = run();
		await flush();
		await run();
		expect(work).toHaveBeenCalledTimes(1);

		first.resolve();
		await running;
		await run();
		expect(work).toHaveBeenCalledTimes(2);
	});

	it('runs two keys on one card one after the other, and other cards at once', async () => {
		const first = deferred();
		const order: string[] = [];
		const gm = { userId: GM.id, viaSocket: false };

		const running = module.runReaction({
			messageId: 'card-1',
			requester: gm,
			lockKey: 'entry-1',
			work: async () => {
				await first.promise;
				order.push('entry-1');
			},
		});
		const sameCard = module.runReaction({
			messageId: 'card-1',
			requester: gm,
			lockKey: 'entry-2',
			work: async () => {
				order.push('entry-2');
			},
		});
		const otherCard = module.queueCardWrite('card-2', async () => {
			order.push('card-2');
		});
		await otherCard;
		await flush();
		expect(order).toEqual(['card-2']);

		first.resolve();
		await Promise.all([running, sameCard]);
		expect(order).toEqual(['card-2', 'entry-1', 'entry-2']);
	});

	it('runs after a plain write on the card in flight, and reads the card when its turn comes', async () => {
		const first = deferred();
		const entries = [entry()];
		const written = module.queueCardWrite('card-1', async () => {
			await first.promise;
			entries[0] = { ...entries[0], used: true };
		});
		const work = vi.fn(async () => {});

		const running = module.runReaction({
			messageId: 'card-1',
			requester: { userId: GM.id, viaSocket: false },
			lockKey: 'entry-1',
			entry: { id: 'entry-1', kind: 'reroll', entries: () => entries },
			work,
		});
		first.resolve();
		await Promise.all([written, running]);

		expect(work).not.toHaveBeenCalled();
		expect(rejectCardRequest).toHaveBeenCalledTimes(1);
	});

	it('gives the work the live entry it names', async () => {
		const live = entry();
		let seen: IncomingReactionEntry | null = null;

		await module.runReaction({
			messageId: 'card-1',
			requester: { userId: OWNER.id, viaSocket: true },
			lockKey: 'entry-1',
			entry: { id: 'entry-1', kind: 'reroll', entries: () => [live] },
			work: async (use) => {
				seen = use.entry;
			},
		});

		expect(seen).toBe(live);
	});

	it.each([
		['an unknown entry', { entries: [entry({ id: 'other' })] }],
		['a used entry', { entries: [entry({ used: true })] }],
		['an entry of another kind', { entries: [entry({ kind: 'redirectToSelf' })] }],
		['a stranger', { userId: STRANGER.id, viaSocket: true }],
		['an unknown user', { userId: 'ghost', viaSocket: true }],
		['a relayed request that claims GM identity', { userId: GM.id, viaSocket: true }],
		['a rule that no longer runs', { rule: { id: 'rule-1', disabled: true } }],
	])('refuses %s, and names the entry to the one who asked', async (_name, scenario) => {
		const {
			entries = [entry()],
			userId = OWNER.id,
			viaSocket = true,
			rule,
		} = scenario as {
			entries?: IncomingReactionEntry[];
			userId?: string;
			viaSocket?: boolean;
			rule?: { id: string; disabled: boolean };
		};
		if (rule) world(rule);
		const work = vi.fn(async () => {});

		await module.runReaction({
			messageId: 'card-1',
			requester: { userId, viaSocket },
			lockKey: 'entry-1',
			entry: { id: 'entry-1', kind: 'reroll', entries: () => entries },
			work,
		});

		expect(work).not.toHaveBeenCalled();
		expect(rejectCardRequest).toHaveBeenCalledWith({
			messageId: 'card-1',
			entryId: 'entry-1',
			userId,
			reasonKey: 'NIMBLE.chat.incomingReactions.useFailed',
		});
	});

	it('drops an entry that no longer stands without a word when the kind asks for that', async () => {
		const work = vi.fn(async () => {});

		await module.runReaction({
			messageId: 'card-1',
			requester: { userId: OWNER.id, viaSocket: true },
			lockKey: null,
			entry: { id: 'entry-1', kind: 'reroll', entries: () => [], silent: true },
			work,
		});

		expect(work).not.toHaveBeenCalled();
		expect(rejectCardRequest).not.toHaveBeenCalled();
	});

	it("sends the work's refusal to the one who asked, with the id the run names", async () => {
		await module.runReaction({
			messageId: 'card-1',
			requester: { userId: OWNER.id, viaSocket: true },
			lockKey: 'remove:line-1',
			refusalId: 'line-1',
			work: async (use) => use.refuse('NIMBLE.test.refused'),
		});

		expect(rejectCardRequest).toHaveBeenCalledWith({
			messageId: 'card-1',
			entryId: 'line-1',
			userId: OWNER.id,
			reasonKey: 'NIMBLE.test.refused',
		});
	});

	it('names no id when the run has none, and the id the work gives when it gives one', async () => {
		await module.runReaction({
			messageId: 'card-1',
			requester: { userId: OWNER.id, viaSocket: true },
			lockKey: null,
			work: async (use) => {
				use.refuse('NIMBLE.test.first');
				use.refuse('NIMBLE.test.second', 'pending-1');
			},
		});

		expect(rejectCardRequest.mock.calls.map(([rejection]) => rejection)).toEqual([
			{ messageId: 'card-1', userId: OWNER.id, reasonKey: 'NIMBLE.test.first' },
			{
				messageId: 'card-1',
				entryId: 'pending-1',
				userId: OWNER.id,
				reasonKey: 'NIMBLE.test.second',
			},
		]);
	});

	it('frees the lock and the queue when the work throws', async () => {
		const run = (work: () => Promise<void>) =>
			module.runReaction({
				messageId: 'card-1',
				requester: { userId: GM.id, viaSocket: false },
				lockKey: 'entry-1',
				work,
			});

		await expect(run(async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
		const work = vi.fn(async () => {});
		await run(work);

		expect(work).toHaveBeenCalledTimes(1);
	});
});

describe('withUsed', () => {
	it('stamps the matching entries used with the patch, and leaves the others', () => {
		const entries = [entry(), entry({ id: 'entry-2' })];

		const result = module.withUsed(entries, (each) => each.id === 'entry-1', { usedAmount: 4 });

		expect(result).toEqual([{ ...entries[0], used: true, usedAmount: 4 }, entries[1]]);
	});
});
