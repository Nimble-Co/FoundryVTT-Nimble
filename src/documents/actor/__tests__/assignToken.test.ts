import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { NimbleBaseActor } from '../base.svelte.js';

/** "Assign Token" of core stores all the data of a token as the prototype token. */
describe('the prototype token, after Assign Token', () => {
	const core = Object.getPrototypeOf(NimbleBaseActor.prototype) as {
		_preUpdate?: (...args: unknown[]) => Promise<unknown>;
	};
	const original = core._preUpdate;
	const utils = foundry.utils as { hasProperty?: unknown };
	const originalHasProperty = utils.hasProperty;
	const square = (spaces: number) => ({ width: spaces, height: spaces, depth: spaces });

	beforeEach(() => {
		core._preUpdate = vi.fn(async () => true);
		utils.hasProperty = (data: object, path: string) =>
			foundry.utils.getProperty(data, path) !== undefined;
	});

	afterEach(() => {
		core._preUpdate = original;
		utils.hasProperty = originalHasProperty;
	});

	async function assign(token: object) {
		const actor = Object.assign(Object.create(NimbleBaseActor.prototype), {
			prototypeToken: { toObject: () => square(3) },
		}) as NimbleBaseActor;
		const changes = { prototypeToken: structuredClone(token) };
		await actor._preUpdate(changes as never, {} as never, {} as never);
		return changes.prototypeToken;
	}

	it('has the own size of a token in a Form, and nothing that the Form stored', async () => {
		const formSize = { own: square(1), given: square(0.5) };
		const other = { someModule: { keep: true } };

		expect(
			await assign({ ...square(0.5), flags: { [SYSTEM_ID]: { formSize }, ...other } }),
		).toEqual({ ...square(1), flags: other });
		expect(await assign({ ...square(0.5), flags: { [SYSTEM_ID]: { formSize, sort: 1 } } })).toEqual(
			{ ...square(1), flags: { [SYSTEM_ID]: { sort: 1 } } },
		);
	});

	it('keeps its size, when the token was made during the Form', async () => {
		const formSize = { own: null, given: square(0.5) };

		expect(await assign({ ...square(0.5), flags: { [SYSTEM_ID]: { formSize } } })).toEqual({
			...square(3),
			flags: {},
		});
	});

	it('has the size of a token that has no Form, as in core', async () => {
		expect(await assign({ ...square(2), flags: {} })).toEqual({ ...square(2), flags: {} });
	});
});
