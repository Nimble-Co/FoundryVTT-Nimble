import { afterEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import type { CopyRefreshRow } from '../compendiumCopyRefresh.js';

const BEASTSHIFT = 'Compendium.nimble.nimble-class-features.Item.beastshift000001';
const RAT_SWARM = 'Compendium.nimble.nimble-monsters.Actor.ratSwarm00000001';

class TestRefresh extends CopyRefreshMigrationBase {
	override readonly version = 999;

	override readonly title = 'Test refresh';

	protected override readonly rows: CopyRefreshRow[] = [
		{
			snapshotId: BEASTSHIFT,
			name: 'Beastshift',
			type: 'feature',
			classIdentifier: 'stormshifter',
			old: { 'system.description': 'old' },
		},
		{
			snapshotId: RAT_SWARM,
			name: 'Rat Swarm',
			type: 'minion',
			old: { 'system.attributes.sizeCategory': 'small' },
		},
	];
}

const PACK: Record<string, unknown> = {
	[`Compendium.${SYSTEM_ID}.nimble-class-features.Item.beastshift000001`]: {
		type: 'feature',
		system: { description: 'new' },
	},
	[`Compendium.${SYSTEM_ID}.nimble-monsters.Actor.ratSwarm00000001`]: {
		type: 'minion',
		system: { attributes: { sizeCategory: 'medium' } },
	},
};

describe('CopyRefreshMigrationBase', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('is a Content Migration that refreshes item and actor copies from the installed pack', async () => {
		const fromUuid = vi.fn(async (uuid: string) =>
			PACK[uuid] ? { toObject: () => structuredClone(PACK[uuid]) } : null,
		);
		vi.stubGlobal('fromUuid', fromUuid);
		const migration = new TestRefresh();
		const feature = {
			name: 'Beastshift',
			type: 'feature',
			system: { description: 'old' },
			_stats: { compendiumSource: BEASTSHIFT },
		};
		const monster = {
			name: 'Rat Swarm',
			type: 'minion',
			system: { attributes: { sizeCategory: 'small' } },
			_stats: { compendiumSource: RAT_SWARM },
		};

		await migration.updateItem(feature, undefined, { uuid: 'Item.beastshift' });
		await migration.updateActor(monster, { uuid: 'Actor.rats' });

		expect(migration.kind).toBe('content');
		expect(feature.system.description).toBe('new');
		expect(monster.system.attributes.sizeCategory).toBe('medium');
	});

	it('throws when the installed pack has no such document', async () => {
		vi.stubGlobal('fromUuid', async () => null);
		const feature = {
			name: 'Beastshift',
			type: 'feature',
			system: { description: 'old' },
			_stats: { compendiumSource: BEASTSHIFT },
		};

		await expect(new TestRefresh().updateItem(feature)).rejects.toThrow(
			`could not read ${BEASTSHIFT}`,
		);
	});
});
