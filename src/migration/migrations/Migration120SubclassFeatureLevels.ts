import { Predicate } from '../../etc/Predicate.js';
import { itemIdentifier } from '../../utils/documents/identifierFromName.js';
import {
	KEPT_ITEM_PATH,
	keptItemKey,
	keptItemLinkOf,
	STARTED_KEPT_ITEMS_PATH,
	type StartedKeptItem,
	startedKeptItemsOf,
} from '../../utils/keptItems/keptItemLink.js';
import localize from '../../utils/localize.js';
import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import { type CopyRefreshRow, sourceIdOf } from '../compendiumCopyRefresh.js';
import { compendiumDocumentId, toInstalledId, toSnapshotId } from '../compendiumSourceId.js';
import type { MigrationContext } from '../MigrationBase.js';
import { stableId } from '../stableId.js';

const FEATURE = 'Compendium.nimble.nimble-class-features.Item.';

type Json = Record<string, any>;

/** The subclass features that were at level 1 or 2, so no level-up gave them. */
const MISSED = [
	{ classIdentifier: 'commander', subclass: 'spellblade', features: ['9luWc0bBrCMNjswr'] },
	{
		classIdentifier: 'oathsworn',
		subclass: 'oathbreaker',
		features: ['ij1nJObO15Whioif', 'QiBDdnMisHdEemWv', 'F5gTAxtcFp7nwOuf'],
	},
	{
		classIdentifier: 'shadowmancer',
		subclass: 'reaver',
		features: ['MxCKm6hlaJqSSG8o', 'pITIwdRHhpnITgn7'],
	},
];

const identifierOf = (item: Json) =>
	itemIdentifier(item.system?.identifier, String(item.name ?? ''));

const packIdOf = (item: Json) => compendiumDocumentId(sourceIdOf(item));

/** The runner creates a new item on an unlinked token without the create option that keeps a link. */
function isUnlinkedToken(uuid: string | null | undefined): boolean {
	return /\.Token\.[^.]+\.Actor\./.test(uuid ?? '');
}

/** The level-up window records a subclass feature in the level of the subclass, so a level down removes it. */
function recordAtLevel3(actor: Json, id: string): void {
	const history = actor.system?.levelUpHistory;
	const entry = Array.isArray(history) ? history.find((row: Json) => row?.level === 3) : null;
	if (!entry) return;
	const ids: string[] = Array.isArray(entry.grantedFeatureIds) ? entry.grantedFeatureIds : [];
	if (!ids.includes(id)) entry.grantedFeatureIds = [...ids, id];
}

/**
 * Gives a Spellblade, Oathbreaker or Reaver of level 3 or higher the subclass features that no
 * level-up gave, and a Keep Item rule's item while its condition is true, as the Keep Item sync
 * gives it. A feature the hero has already stays as it is.
 */
class Migration120SubclassFeatureLevels extends CopyRefreshMigrationBase {
	static override readonly version = 120;

	override readonly version = Migration120SubclassFeatureLevels.version;

	override readonly title = 'Subclass features at level 3';

	override async updateActor(source: any, context?: MigrationContext): Promise<void> {
		await super.updateActor(source, context);
		if (source?.type !== 'character' || !Array.isArray(source.items)) return;
		if (isUnlinkedToken(context?.uuid)) return;
		for (const row of MISSED) {
			const subclass = source.items.find(
				(item: Json) =>
					item?.type === 'subclass' &&
					item.system?.parentClass === row.classIdentifier &&
					identifierOf(item) === row.subclass,
			);
			const parent = source.items.find(
				(item: Json) => item?.type === 'class' && identifierOf(item) === row.classIdentifier,
			);
			if (!subclass || Number(parent?.system?.classLevel ?? 0) < 3) continue;
			for (const id of row.features) await this.#addFeature(source, subclass, id, context);
		}
		await this.#keepItems(source, context);
	}

	async #addFeature(actor: Json, subclass: Json, id: string, context?: MigrationContext) {
		if (actor.items.some((item: Json) => packIdOf(item) === id)) return;
		const snapshotId = `${FEATURE}${id}`;
		const pack = await this.copyRefresh.packDocument(snapshotId, 'feature');
		const row: Json = { ...foundry.utils.deepClone(pack), _id: stableId(`${actor._id}.${id}`) };
		if (context?.keeps?.(row) === false) return;
		row._stats = { ...row._stats, compendiumSource: toInstalledId(snapshotId) };
		actor.items.push(row);
		if (context?.keeps?.(actor) !== false) recordAtLevel3(actor, row._id);
		context?.note?.(
			actor,
			localize('NIMBLE.migration.report.subclassFeatureAdded', {
				feature: String(row.name),
				subclass: String(subclass.name),
			}),
		);
	}

	/** The Keep Item rules of a feature, from the pack when the refresh gives the copy the pack rules. */
	async #keepRules(feature: Json): Promise<Json[]> {
		const pack = await this.copyRefresh.refreshedPack(feature).catch(() => null);
		const rules = (pack ?? feature).system?.rules;
		return (Array.isArray(rules) ? rules : []).filter(
			(rule: Json) => rule?.type === 'keepItem' && rule.disabled !== true && rule.uuid,
		);
	}

	async #keepItems(actor: Json, context?: MigrationContext): Promise<void> {
		const features = actor.items.filter((item: Json) => item?.type === 'feature');
		const tags = new Set<string>(features.map((item: Json) => `feature:${identifierOf(item)}`));
		const started = startedKeptItemsOf(actor);
		const record: StartedKeptItem[] = [...started];
		for (const holder of features) {
			for (const rule of await this.#keepRules(holder)) {
				if (!new Predicate(rule.predicate ?? {}).test(tags)) continue;
				const link = { item: String(holder._id), rule: String(rule.id) };
				const key = keptItemKey(link);
				const uuid = String(rule.uuid);
				if (started.some((entry) => entry.grant === key && entry.uuid === uuid)) continue;
				const kept = await this.#keep(actor, holder, link, uuid, context);
				if (kept) record.push({ grant: key, uuid });
			}
		}
		if (record.length > started.length && context?.keeps?.(actor) !== false) {
			foundry.utils.setProperty(actor, STARTED_KEPT_ITEMS_PATH, record);
		}
	}

	/** Links the copy the hero has by hand, or adds a linked copy. False when the GM keeps it out. */
	async #keep(
		actor: Json,
		holder: Json,
		link: { item: string; rule: string },
		uuid: string,
		context?: MigrationContext,
	): Promise<boolean> {
		const id = compendiumDocumentId(uuid);
		const linked = actor.items.find((item: Json) => {
			const own = keptItemLinkOf(item);
			return own && keptItemKey(own) === keptItemKey(link) && packIdOf(item) === id;
		});
		if (linked) return true;
		const hand = actor.items.find((item: Json) => !keptItemLinkOf(item) && packIdOf(item) === id);
		const snapshotId = toSnapshotId(uuid) ?? uuid;
		const row: Json = hand ?? {
			...foundry.utils.deepClone(await this.copyRefresh.packDocument(snapshotId, 'feature')),
			_id: stableId(`${actor._id}.${keptItemKey(link)}`),
		};
		if (context?.keeps?.(row) === false) return false;
		if (!hand) {
			row._stats = { ...row._stats, compendiumSource: uuid };
			actor.items.push(row);
		}
		foundry.utils.setProperty(row, KEPT_ITEM_PATH, { ...link });
		context?.note?.(
			actor,
			localize(`NIMBLE.migration.report.${hand ? 'keptItemLinked' : 'keptItemAdded'}`, {
				item: String(row.name),
				feature: String(holder.name),
			}),
		);
		return true;
	}

	// Generated from `git diff 3d8a52049 -- packs`: each changed pack document and its old values.
	protected override readonly rows: CopyRefreshRow[] = [
		{
			snapshotId: `${FEATURE}9luWc0bBrCMNjswr`,
			name: 'Arcane Command',
			type: 'feature',
			classIdentifier: 'commander',
			old: { 'system.rules': [], 'system.gainedAtLevel': 1, 'system.gainedAtLevels': [1] },
		},
		{
			snapshotId: `${FEATURE}cVeLhWCWwgHOhWn8`,
			name: 'Borne Upon the Wind',
			type: 'feature',
			classIdentifier: 'commander',
			old: { 'system.rules': [], 'system.gainedAtLevel': 1, 'system.gainedAtLevels': [1] },
		},
		{
			snapshotId: `${FEATURE}jvphGUvKuj3AyZJ8`,
			name: 'Crystalline Armor',
			type: 'feature',
			classIdentifier: 'commander',
			old: {
				'system.rules': [
					{
						type: 'chargePool',
						disabled: false,
						id: 'crystalline-armor-use-pool',
						identifier: 'crystalline-armor-use',
						label: 'Crystalline Armor use',
						predicate: {},
						priority: 1,
						scope: 'item',
						max: '1',
						dieSize: null,
						initial: 'max',
						recoveries: [{ trigger: 'encounterStart', mode: 'refresh', value: '1' }],
					},
					{
						type: 'chargeConsumer',
						disabled: false,
						id: 'crystalline-armor-use-consumer',
						identifier: '',
						label: '',
						predicate: {},
						priority: 2,
						poolIdentifier: 'crystalline-armor-use',
						poolScope: 'item',
						cost: '1',
					},
				],
				'system.gainedAtLevel': 1,
				'system.gainedAtLevels': [1],
			},
		},
		{
			snapshotId: `${FEATURE}PHKMZxbcbhd2aExR`,
			name: 'Flashstep',
			type: 'feature',
			classIdentifier: 'commander',
			old: { 'system.rules': [], 'system.gainedAtLevel': 1, 'system.gainedAtLevels': [1] },
		},
		{
			snapshotId: `${FEATURE}yQCt2lFzah1OcAng`,
			name: 'Glimmering Decree',
			type: 'feature',
			classIdentifier: 'commander',
			old: { 'system.rules': [], 'system.gainedAtLevel': 1, 'system.gainedAtLevels': [1] },
		},
		{
			snapshotId: `${FEATURE}k4Do4QKCYg68ThuR`,
			name: 'Rising Phoenix',
			type: 'feature',
			classIdentifier: 'commander',
			old: {
				'system.rules': [
					{
						type: 'chargePool',
						disabled: false,
						id: 'rising-phoenix-use-pool',
						identifier: 'rising-phoenix-use',
						label: 'Rising Phoenix use',
						predicate: {},
						priority: 1,
						scope: 'item',
						max: '1',
						dieSize: null,
						initial: 'max',
						recoveries: [{ trigger: 'encounterStart', mode: 'refresh', value: '1' }],
					},
					{
						type: 'chargeConsumer',
						disabled: false,
						id: 'rising-phoenix-use-consumer',
						identifier: '',
						label: '',
						predicate: {},
						priority: 2,
						poolIdentifier: 'rising-phoenix-use',
						poolScope: 'item',
						cost: '1',
					},
					{
						type: 'resourceCost',
						disabled: false,
						id: 'rising-phoenix-hit-dice',
						identifier: '',
						label: 'Rising Phoenix',
						predicate: {},
						priority: 3,
						kind: 'hitDice',
						spendMode: 'fixed',
						amount: '1',
						min: '1',
						max: '1',
						beyond: 'notAllowed',
						hitDiceMin: '1',
						hitDiceMax: '',
						fieldRestMaximize: false,
					},
					{
						type: 'wouldDropToZero',
						disabled: false,
						id: 'rising-phoenix-drop',
						identifier: '',
						label: '',
						predicate: {},
						priority: 4,
						response: 'useItem',
						choice: 'offer',
						woundInstead: '',
						moveDistance: '',
						moveDirection: 'any',
						onlyAttack: false,
						chargePoolIdentifier: '',
						watch: 'self',
						reach: 0,
					},
				],
				'system.gainedAtLevel': 1,
				'system.gainedAtLevels': [1],
			},
		},
		{
			snapshotId: `${FEATURE}tBBwkxBjmHarCgPU`,
			name: 'Withering Strike',
			type: 'feature',
			classIdentifier: 'commander',
			old: {
				'system.rules': [
					{
						type: 'offerAttackBonus',
						disabled: false,
						id: 'withering-strike-necrotic',
						identifier: '',
						label: 'Withering Strike',
						predicate: {},
						priority: 1,
						offerSource: 'coordinated-strike',
						originAttacker: 'anyone',
						damage: '@pools.combat-dice.faces',
						damageType: 'necrotic',
						primaryDie: 0,
					},
					{
						type: 'applyCondition',
						disabled: false,
						id: 'withering-strike-undead-hit',
						identifier: '',
						label: 'Withering Strike: considered undead',
						predicate: {},
						priority: 1,
						condition: '',
						trigger: 'onHit',
						effectId: 'ek1iEr1yAJm5bkIe',
						wounds: 0,
						attackSource: 'any',
						attackOrigin: 'coordinated-strike',
						originAttacker: 'anyone',
						manaAtLeast: 0,
					},
					{
						type: 'applyCondition',
						disabled: false,
						id: 'withering-strike-undead-crit',
						identifier: '',
						label: 'Withering Strike: considered undead',
						predicate: {},
						priority: 1,
						condition: '',
						trigger: 'onCrit',
						effectId: 'ek1iEr1yAJm5bkIe',
						wounds: 0,
						attackSource: 'any',
						attackOrigin: 'coordinated-strike',
						originAttacker: 'anyone',
						manaAtLeast: 0,
					},
				],
				'system.gainedAtLevel': 1,
				'system.gainedAtLevels': [1],
			},
		},
		{
			snapshotId: `${FEATURE}DnVxVRGpYco6AA98`,
			name: 'Small - Go for the Throat!',
			type: 'feature',
			classIdentifier: 'hunter',
			old: { 'system.gainedAtLevel': 1, 'system.gainedAtLevels': [1, 11, 15] },
		},
		{
			snapshotId: `${FEATURE}00HPS1fSEtILkMxc`,
			name: 'Small - Keen Eyes',
			type: 'feature',
			classIdentifier: 'hunter',
			old: { 'system.gainedAtLevel': 1, 'system.gainedAtLevels': [1, 7, 11] },
		},
		{
			snapshotId: `${FEATURE}GGSs5oI7c578HH9x`,
			name: 'Small - Protect Me!',
			type: 'feature',
			classIdentifier: 'hunter',
			old: { 'system.gainedAtLevel': 2, 'system.gainedAtLevels': [2, 7] },
		},
		{
			snapshotId: `${FEATURE}ij1nJObO15Whioif`,
			name: 'Aura of Suffering',
			type: 'feature',
			classIdentifier: 'oathsworn',
			old: { 'system.gainedAtLevel': 1, 'system.gainedAtLevels': [1] },
		},
		{
			snapshotId: `${FEATURE}QiBDdnMisHdEemWv`,
			name: 'Dark Benediction',
			type: 'feature',
			classIdentifier: 'oathsworn',
			old: { 'system.gainedAtLevel': 2, 'system.gainedAtLevels': [2] },
		},
		{
			snapshotId: `${FEATURE}F5gTAxtcFp7nwOuf`,
			name: 'Paragon of Power',
			type: 'feature',
			classIdentifier: 'oathsworn',
			old: { 'system.gainedAtLevel': 2, 'system.gainedAtLevels': [2] },
		},
		{
			snapshotId: `${FEATURE}MxCKm6hlaJqSSG8o`,
			name: 'Bonescythe',
			type: 'feature',
			classIdentifier: 'shadowmancer',
			old: { 'system.gainedAtLevel': 1, 'system.gainedAtLevels': [1] },
		},
		{
			snapshotId: `${FEATURE}pITIwdRHhpnITgn7`,
			name: 'Hollow One',
			type: 'feature',
			classIdentifier: 'shadowmancer',
			old: { 'system.gainedAtLevel': 1, 'system.gainedAtLevels': [1] },
		},
	];
}

export { Migration120SubclassFeatureLevels };
