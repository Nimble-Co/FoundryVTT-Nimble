import { describe, expect, it, vi } from 'vitest';

const wait = vi.fn();

vi.mock('#utils/localize.js', () => ({
	default: (key: string) => key,
}));

const SMALL = 'Compendium.nimble.nimble-class-features.Item.small';

function actor(held: string[] = []) {
	const created: object[] = [];
	return {
		created,
		items: {
			get: () => ({
				system: {
					levelUpOptions: [
						{ id: 'small', label: 'Small companion', rules: [{ type: 'grantItem', uuid: SMALL }] },
						{
							id: 'small-swap',
							releases: { group: 'tricks', count: 2 },
							label: 'Small companion, and swap',
							rules: [
								{ type: 'grantItem', uuid: SMALL },
								{ type: 'grantItem', uuid: 'Compendium.nimble.nimble-class-features.Item.throat' },
							],
						},
					],
				},
			}),
			contents: held.map((source) => ({ _stats: { compendiumSource: source } })),
		},
		createEmbeddedDocuments: vi.fn(async (_type: string, data: object[]) => {
			created.push(...data);
		}),
	};
}

describe('chooseBeastSize', () => {
	it('grants the size the hunter picks, and not the swap that releases other choices', async () => {
		wait.mockResolvedValue('small');
		(foundry.applications.api as unknown as { DialogV2: { wait: typeof wait } }).DialogV2 = {
			wait,
		};
		vi.stubGlobal('fromUuid', async (uuid: string) => ({
			toObject: () => ({ _id: 'compendium', name: uuid, _stats: {} }),
		}));
		const { default: chooseBeastSize } = await import('../chooseBeastSize.js');
		const hero = actor();

		await chooseBeastSize(hero as never, 'beast');

		expect(wait.mock.calls.at(-1)?.[0].content).not.toContain('small-swap');
		expect(hero.created).toEqual([{ name: SMALL, _stats: { compendiumSource: SMALL } }]);
	});

	it('leaves a size that level-up already granted', async () => {
		wait.mockClear();
		const { default: chooseBeastSize } = await import('../chooseBeastSize.js');

		await chooseBeastSize(actor([SMALL]) as never, 'beast');

		expect(wait).not.toHaveBeenCalled();
	});
});
