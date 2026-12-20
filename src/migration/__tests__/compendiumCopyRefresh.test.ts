import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompendiumCopyRefresh, type CopyRefreshRow } from '../compendiumCopyRefresh.js';

const FEATURES = 'Compendium.nimble.nimble-class-features.Item.';
const FIREBRAND = `${FEATURES}k8CKWZXbSRAa0yO4`;
const NEW_RULE = { id: 'grant', type: 'grantSpells' };

const firebrandRow: CopyRefreshRow = {
	snapshotId: FIREBRAND,
	name: 'Firebrand',
	type: 'feature',
	classIdentifier: 'commander',
	old: { 'system.rules': [{ id: 'old', type: 'note' }] },
};

function packWith(documents: Record<string, unknown>) {
	const reads: string[] = [];
	const read = async (snapshotId: string) => {
		reads.push(snapshotId);
		return documents[snapshotId] ?? null;
	};
	return { read, reads };
}

const firebrandPack = () =>
	packWith({
		[FIREBRAND]: {
			name: 'Firebrand',
			type: 'feature',
			system: { rules: [NEW_RULE], description: 'new' },
		},
	});

function copy(extra: Record<string, unknown> = {}, system: Record<string, unknown> = {}) {
	return {
		name: 'Firebrand',
		type: 'feature',
		system: { class: 'commander', rules: [{ id: 'old', type: 'note' }], ...system },
		...extra,
	} as Record<string, any>;
}

const fromPack = (sourceId: string) => ({ _stats: { compendiumSource: sourceId } });

describe('CompendiumCopyRefresh', () => {
	describe('a copy matched by its compendium id', () => {
		it('takes the pack value at each path while it holds the old value', async () => {
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: firebrandPack().read });
			const source = copy(fromPack(FIREBRAND));

			await refresh.refresh(source);

			expect(source.system.rules).toEqual([NEW_RULE]);
		});

		it('matches the old class feature pack id and the dev namespace', async () => {
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: firebrandPack().read });
			const legacy = copy(fromPack('Compendium.nimble.class-features.Item.k8CKWZXbSRAa0yO4'));
			const dev = copy(
				fromPack(`Compendium.nimble-dev.nimble-class-features.Item.k8CKWZXbSRAa0yO4`),
			);

			await refresh.refresh(legacy);
			await refresh.refresh(dev);

			expect(legacy.system.rules).toEqual([NEW_RULE]);
			expect(dev.system.rules).toEqual([NEW_RULE]);
		});

		it('never falls back to the name when the compendium id names another document', async () => {
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: firebrandPack().read });
			const source = copy(fromPack(`${FEATURES}someOtherFeature`));

			await refresh.refresh(source);

			expect(source.system.rules).toEqual([{ id: 'old', type: 'note' }]);
		});

		it('leaves a copy of another type than the row alone', async () => {
			const pack = firebrandPack();
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: pack.read });
			const source = copy({ ...fromPack(FIREBRAND), type: 'spell' });

			await refresh.refresh(source);

			expect(source.system.rules).toEqual([{ id: 'old', type: 'note' }]);
			expect(pack.reads).toEqual([]);
		});
	});

	describe('a copy with no compendium id', () => {
		it('matches by name, type and class', async () => {
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: firebrandPack().read });
			const source = copy({ name: ' firebrand ' });
			const otherClass = copy({}, { class: 'mage' });
			const otherType = copy({ type: 'spell' });

			for (const document of [source, otherClass, otherType]) await refresh.refresh(document);

			expect(source.system.rules).toEqual([NEW_RULE]);
			expect(otherClass.system.rules).toEqual([{ id: 'old', type: 'note' }]);
			expect(otherType.system.rules).toEqual([{ id: 'old', type: 'note' }]);
		});

		it('is refused when the old data is only empty defaults, so a homebrew item stays', async () => {
			const emptyRow = { ...firebrandRow, old: { 'system.rules': [], 'system.description': '' } };
			const refresh = new CompendiumCopyRefresh([emptyRow], { read: firebrandPack().read });
			const homebrew = copy({}, { rules: [], description: '' });
			const packCopy = copy(fromPack(FIREBRAND), { rules: [], description: '' });

			await refresh.refresh(homebrew);
			await refresh.refresh(packCopy);

			expect(homebrew.system.rules).toEqual([]);
			expect(packCopy.system.rules).toEqual([NEW_RULE]);
		});
	});

	describe('the compare with the old value', () => {
		const twoPathRow: CopyRefreshRow = {
			...firebrandRow,
			old: { 'system.rules': [{ id: 'old', type: 'note' }], 'system.description': 'old' },
		};

		function gmEditLog() {
			const named: { name: unknown; paths: string[] }[] = [];
			return {
				named,
				context: {
					uuid: 'Item.firebrand',
					gmEdited: (source: any, paths: string[]) => named.push({ name: source.name, paths }),
				},
			};
		}

		it('changes no path of a copy that the GM edited at one path, and names it', async () => {
			const refresh = new CompendiumCopyRefresh([twoPathRow], { read: firebrandPack().read });
			const source = copy(fromPack(FIREBRAND), { description: 'my own text' });
			const log = gmEditLog();

			await refresh.refresh(source, log.context);

			expect(source.system.rules).toEqual([{ id: 'old', type: 'note' }]);
			expect(source.system.description).toBe('my own text');
			expect(log.named).toEqual([{ name: 'Firebrand', paths: ['system.description'] }]);
		});

		it('says nothing of a copy that already holds the pack value', async () => {
			const refresh = new CompendiumCopyRefresh([twoPathRow], { read: firebrandPack().read });
			const source = copy(fromPack(FIREBRAND), { rules: [NEW_RULE], description: 'new' });
			const log = gmEditLog();

			await refresh.refresh(source, log.context);

			expect(log.named).toEqual([]);
		});

		it('changes a copy that holds the pack value at one path and the old value at the other', async () => {
			const refresh = new CompendiumCopyRefresh([twoPathRow], { read: firebrandPack().read });
			const source = copy(fromPack(FIREBRAND), { rules: [NEW_RULE], description: 'old' });
			const log = gmEditLog();

			await refresh.refresh(source, log.context);

			expect(source.system).toMatchObject({ rules: [NEW_RULE], description: 'new' });
			expect(log.named).toEqual([]);
		});

		it('takes a field the copy never stored as the empty default the old value is', async () => {
			const row = { ...firebrandRow, old: { 'system.rules': [] } };
			const refresh = new CompendiumCopyRefresh([row], { read: firebrandPack().read });
			const source = copy(fromPack(FIREBRAND));
			delete source.system.rules;
			const log = gmEditLog();

			await refresh.refresh(source, log.context);

			expect(source.system.rules).toEqual([NEW_RULE]);
			expect(log.named).toEqual([]);
		});

		it('compares by content, whatever the order of the object keys', async () => {
			const refresh = new CompendiumCopyRefresh([twoPathRow], { read: firebrandPack().read });
			const source = copy(fromPack(FIREBRAND), {
				rules: [{ type: 'note', id: 'old' }],
				description: 'old',
			});

			await refresh.refresh(source);

			expect(source.system).toMatchObject({ rules: [NEW_RULE], description: 'new' });
		});

		describe('item effects', () => {
			afterEach(() => vi.unstubAllGlobals());

			it('compare after the defaults Foundry fills in, without _stats or sort', async () => {
				vi.stubGlobal('ActiveEffect', {
					implementation: {
						cleanData: (data: Record<string, unknown>) => ({ disabled: false, ...data }),
					},
				});
				const oldEffect = { _id: 'aura', name: 'Aura' };
				const newEffect = { _id: 'aura', name: 'Aura of Flame' };
				const row = { ...firebrandRow, old: { effects: [oldEffect] } };
				const pack = packWith({ [FIREBRAND]: { type: 'feature', effects: [newEffect] } });
				const refresh = new CompendiumCopyRefresh([row], { read: pack.read });
				const source = copy({
					...fromPack(FIREBRAND),
					effects: [{ ...oldEffect, disabled: false, sort: 0, _stats: { modifiedTime: 1 } }],
				});

				await refresh.refresh(source);

				expect(source.effects).toEqual([newEffect]);
			});
		});
	});

	describe('a failure throws, so the Migration Report names the document', () => {
		it('throws when the pack document cannot be read', async () => {
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: packWith({}).read });

			await expect(refresh.refresh(copy(fromPack(FIREBRAND)))).rejects.toThrow(
				`could not read ${FIREBRAND}`,
			);
		});

		it('throws when the pack document has no value at a changed path', async () => {
			const row = { ...firebrandRow, old: { ...firebrandRow.old, 'system.activation.cost': {} } };
			const refresh = new CompendiumCopyRefresh([row], { read: firebrandPack().read });
			const source = copy(fromPack(FIREBRAND), { activation: { cost: {} } });

			await expect(refresh.refresh(source)).rejects.toThrow(
				`${FIREBRAND} has no system.activation.cost`,
			);
			expect(source.system.rules).toEqual([{ id: 'old', type: 'note' }]);
		});

		it('throws when the pack document is of another type than the row', async () => {
			const pack = packWith({ [FIREBRAND]: { type: 'spell', system: { rules: [] } } });
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: pack.read });

			await expect(refresh.refresh(copy(fromPack(FIREBRAND)))).rejects.toThrow(
				`${FIREBRAND} is a spell, not a feature`,
			);
		});

		it('also throws for a copy the GM edited, as the pack is broken for every copy', async () => {
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: packWith({}).read });
			const source = copy(fromPack(FIREBRAND), { rules: [] });

			await expect(refresh.refresh(source)).rejects.toThrow(`could not read ${FIREBRAND}`);
		});
	});

	it('reads each pack document once, and only for a copy it matches', async () => {
		const pack = firebrandPack();
		const refresh = new CompendiumCopyRefresh([firebrandRow], { read: pack.read });

		await refresh.refresh(copy(fromPack(FIREBRAND)));
		await refresh.refresh(copy(fromPack(FIREBRAND)));
		await refresh.refresh(copy({ name: 'Climber' }));

		expect(pack.reads).toEqual([FIREBRAND]);
	});
	describe('the pack data a copy holds after the refresh', () => {
		it('is the pack document for a copy with the old or the pack value, and the copy stays', async () => {
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: firebrandPack().read });
			const old = copy(fromPack(FIREBRAND));
			const current = copy(fromPack(FIREBRAND), { rules: [NEW_RULE] });

			expect((await refresh.refreshedPack(old))?.system).toEqual({
				rules: [NEW_RULE],
				description: 'new',
			});
			expect((await refresh.refreshedPack(current))?.system).toMatchObject({ rules: [NEW_RULE] });
			expect(old.system.rules).toEqual([{ id: 'old', type: 'note' }]);
		});

		it('is null for a copy the GM edited, and for a copy that no row matches', async () => {
			const refresh = new CompendiumCopyRefresh([firebrandRow], { read: firebrandPack().read });
			const edited = copy(fromPack(FIREBRAND), { rules: [{ id: 'mine', type: 'note' }] });

			expect(await refresh.refreshedPack(edited)).toBeNull();
			expect(await refresh.refreshedPack(copy({ name: 'Climber' }))).toBeNull();
		});
	});

	describe('a pack document by its id', () => {
		const SPELL = 'Compendium.nimble.nimble-spells.Item.ZPGz8EiVxGobHTA0';

		it('is read once, and throws when it cannot be read or is of another type', async () => {
			const pack = packWith({ [SPELL]: { name: 'Enchant Weapon', type: 'spell' } });
			const refresh = new CompendiumCopyRefresh([], { read: pack.read });

			expect((await refresh.packDocument(SPELL, 'spell')).name).toBe('Enchant Weapon');
			await refresh.packDocument(SPELL, 'spell');
			expect(pack.reads).toEqual([SPELL]);
			await expect(refresh.packDocument(SPELL, 'feature')).rejects.toThrow(
				`${SPELL} is a spell, not a feature`,
			);
			await expect(refresh.packDocument(`${SPELL}x`, 'spell')).rejects.toThrow(
				`could not read ${SPELL}x`,
			);
		});
	});
});
