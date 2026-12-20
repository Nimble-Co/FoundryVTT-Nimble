import { isNonEquippableObject } from '../../utils/equippableObjectTypes.js';
import localize from '../../utils/localize.js';
import { GRANTED_SPELL_PATH, grantedSpellLinkOf } from '../../utils/spell/grantedSpellLink.js';
import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import { type CopyRefreshRow, sourceIdOf } from '../compendiumCopyRefresh.js';
import { compendiumDocumentId, toInstalledId, toSnapshotId } from '../compendiumSourceId.js';
import type { MigrationContext } from '../MigrationBase.js';

const FEATURE = 'Compendium.nimble.nimble-class-features.Item.';
const MAGIC_ITEM = 'Compendium.nimble.nimble-magic-items.Item.';
/** A spell uuid inside old rules: copies hold it in the namespace of the install. */
const SPELL = toInstalledId('Compendium.nimble.nimble-spells.Item.');

/** The named grants whose spells a hero gets. A grant that lets the player pick stays a choice. */
const FEATURE_GRANTS = new Set([
	'enveloped-by-the-master-dragonform',
	'cryomancers-reprisal-ice-spells',
	'firebrand-enchant-weapon',
	'well-all-burn-pyroclasm',
	'shadowfrost-rimeblades',
]);

/** A grant that gave a plain spell row before: the row gets the link, and no second row comes. */
const LINKS_PLAIN_ROW = 'firebrand-enchant-weapon';

/** Before, stowing an object turned off all its rules. These types now stay on while it is not equipped. */
const ON_WHEN_NOT_EQUIPPED = new Set(['grantSpells', 'chargePool', 'chargeConsumer']);

type Json = Record<string, any>;

interface FeatureGrant {
	id: string;
	uuids: string[];
}

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** The same id in the review plan and in the run, so the GM can keep a new row out. */
function stableId(seed: string): string {
	let id = '';
	for (let round = 0; id.length < 16; round += 1) {
		let hash = 0x811c9dc5 ^ round;
		for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
		id += ID_CHARS[(hash >>> 0) % ID_CHARS.length];
	}
	return id;
}

function featureGrantsOf(item: Json): FeatureGrant[] {
	const rules = Array.isArray(item.system?.rules) ? item.system.rules : [];
	return rules
		.filter(
			(rule: Json) =>
				rule?.type === 'grantSpells' &&
				FEATURE_GRANTS.has(rule.id) &&
				(rule.mode ?? 'auto') === 'auto' &&
				Array.isArray(rule.uuids),
		)
		.map((rule: Json) => ({
			id: rule.id,
			uuids: [
				...new Set<string>(rule.uuids.filter((uuid: unknown) => typeof uuid === 'string' && uuid)),
			],
		}));
}

function nameOf(item: Json): string {
	return typeof item.name === 'string' ? item.name.trim().toLowerCase() : '';
}

/** A row of this pack spell: by its compendium id, else by its name. */
function isRowOf(item: Json, spell: Json, spellId: string): boolean {
	const id = compendiumDocumentId(sourceIdOf(item));
	return id ? id === spellId : nameOf(item) === nameOf(spell);
}

/** The level-up window records a Granted Spell in the level of its feature, so a level down removes it. */
function recordInHistory(actor: Json, feature: Json, spellId: string): void {
	const history = actor.system?.levelUpHistory;
	if (!Array.isArray(history)) return;
	const entry = history.find((row: Json) => row?.grantedFeatureIds?.includes(feature._id));
	if (!entry) return;
	const ids: string[] = Array.isArray(entry.grantedSpellIds) ? entry.grantedSpellIds : [];
	if (!ids.includes(spellId)) entry.grantedSpellIds = [...ids, spellId];
}

/** The runner creates a new item on an unlinked token without the create option that keeps a link. */
function isUnlinkedToken(uuid: string | null | undefined): boolean {
	return /\.Token\.[^.]+\.Actor\./.test(uuid ?? '');
}

/**
 * Brings existing copies up to the spell grants the pack now ships, gives a hero the Granted Spells
 * of the features it has, and turns on again the rules that stay on while an object is not equipped.
 */
class Migration117SpellGrantsContent extends CopyRefreshMigrationBase {
	static override readonly version = 117;

	override readonly version = Migration117SpellGrantsContent.version;

	override readonly title = 'Spell grants';

	/**
	 * A feature that the refresh leaves with the pack rules gives the Granted Spells of those rules,
	 * linked the way the level-up window links them. A spell the hero has by hand stays as it is. A
	 * feature the GM keeps out or edited, or a feature on an unlinked token, gives nothing.
	 */
	override async updateActor(source: any, context?: MigrationContext): Promise<void> {
		await super.updateActor(source, context);
		if (source?.type !== 'character' || !Array.isArray(source.items)) return;
		if (isUnlinkedToken(context?.uuid)) return;
		const features = source.items.filter((item: Json) => item?.type === 'feature');
		for (const feature of features) {
			if (context?.keeps?.(feature) === false) continue;
			// A pack that cannot be read throws in the item hook, which names the feature.
			const pack = await this.copyRefresh.refreshedPack(feature).catch(() => null);
			if (!pack) continue;
			for (const grant of featureGrantsOf(pack)) {
				for (const uuid of grant.uuids) {
					await this.#grant(source, feature, grant.id, uuid, context);
				}
			}
		}
	}

	override async alwaysUpdateItem(
		source: any,
		_parent?: any,
		context?: MigrationContext,
	): Promise<void> {
		if (!isNonEquippableObject(source) || source.system?.equipped === true) return;
		const rules = Array.isArray(source.system?.rules) ? source.system.rules : [];
		const off = rules.filter(
			(rule: Json) => ON_WHEN_NOT_EQUIPPED.has(rule?.type) && rule.disabled === true,
		);
		if (off.length === 0) return;
		for (const rule of off) rule.disabled = false;
		context?.note?.(
			source,
			localize('NIMBLE.migration.report.rulesOnWhileNotEquipped', {
				rules: off.map((rule: Json) => String(rule.label || rule.type)).join(', '),
			}),
		);
	}

	async #grant(
		actor: Json,
		feature: Json,
		rule: string,
		uuid: string,
		context?: MigrationContext,
	): Promise<void> {
		const snapshotId = toSnapshotId(uuid) ?? uuid;
		const spellId = compendiumDocumentId(snapshotId);
		if (!spellId) return;
		const spell = await this.copyRefresh.packDocument(snapshotId, 'spell');
		const spells = actor.items.filter((item: Json) => item?.type === 'spell');
		const linked = spells.some((item: Json) => {
			const link = grantedSpellLinkOf(item);
			return link?.item === feature._id && link?.rule === rule && isRowOf(item, spell, spellId);
		});
		if (linked) return;
		const plain =
			rule === LINKS_PLAIN_ROW
				? spells.find((item: Json) => !grantedSpellLinkOf(item) && isRowOf(item, spell, spellId))
				: null;
		const row: Json = plain ?? {
			...foundry.utils.deepClone(spell),
			_id: stableId(`${actor._id}.${feature._id}.${rule}.${spellId}`),
		};
		if (context?.keeps?.(row) === false) return;
		if (!plain) {
			row._stats = { ...row._stats, compendiumSource: toInstalledId(snapshotId) };
			actor.items.push(row);
		}
		foundry.utils.setProperty(row, GRANTED_SPELL_PATH, { item: feature._id, rule, stays: true });
		if (context?.keeps?.(actor) !== false) recordInHistory(actor, feature, row._id);
		context?.note?.(
			actor,
			localize(`NIMBLE.migration.report.${plain ? 'grantedSpellLinked' : 'grantedSpellAdded'}`, {
				spell: String(row.name),
				feature: String(feature.name),
			}),
		);
	}

	// Generated from `git diff cf5923d56 -- packs`: each changed pack document and its old rules.
	protected override readonly rows: CopyRefreshRow[] = [
		{
			snapshotId: `${FEATURE}yeWco5ulpJNyhPVx`,
			name: 'Deep Knowledge',
			type: 'feature',
			classIdentifier: 'commander',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${FEATURE}k8CKWZXbSRAa0yO4`,
			name: 'Firebrand',
			type: 'feature',
			classIdentifier: 'commander',
			old: {
				'system.rules': [
					{
						type: 'grantSpells',
						disabled: false,
						id: 'firebrand-enchant-weapon',
						identifier: '',
						label: '',
						predicate: {},
						priority: 1,
						uuids: [`${SPELL}ZPGz8EiVxGobHTA0`],
						mode: 'auto',
					},
					{
						type: 'useItemFree',
						disabled: false,
						id: 'firebrand-initiative',
						identifier: '',
						label: 'Firebrand',
						predicate: {},
						priority: 1,
						itemIdentifier: 'enchant-weapon',
						triggers: ['onInitiative'],
						manaAtLeast: 0,
						freeOf: ['uses', 'mana'],
						upcast: true,
					},
				],
			},
		},
		{
			snapshotId: `${FEATURE}smUoANfxnZS95YVz`,
			name: 'Vengeful Blast',
			type: 'feature',
			classIdentifier: 'shadowmancer',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${FEATURE}vrsiSOvF2Bdq6WcV`,
			name: "Cryomancer's Reprisal",
			type: 'feature',
			classIdentifier: 'shadowmancer',
			old: {
				'system.rules': [
					{
						type: 'useOption',
						disabled: false,
						id: 'cryomancers-reprisal-option',
						identifier: '',
						label: "Cryomancer's Reprisal",
						predicate: {},
						priority: 1,
						target: 'spell',
						tieredOnly: false,
						singleTargetOnly: false,
						schools: ['ice'],
						spells: [],
						kind: 'hp',
						spendMode: 'fixed',
						amount: 'floor(@attributes.hp.max / 2)',
						min: '1',
						max: '1',
						beyond: 'notAllowed',
						chargePoolIdentifier: '',
						actionDelta: 0,
						actionMinimum: 0,
						rangePerMana: 0,
						cardNote: '',
						damageTypes: [],
						manaDelta: 0,
						manaMinimum: 0,
						freeCopy: false,
						replacesSpellCost: true,
						manaSet: null,
						effectId: 'v9X2IhmFjekoLd6Q',
						picks: [],
					},
				],
			},
		},
		{
			snapshotId: `${FEATURE}qihi3i4aGFMlvg00`,
			name: 'Shadowfrost',
			type: 'feature',
			classIdentifier: 'shadowmancer',
			old: {
				'system.rules': [
					{
						type: 'useOption',
						disabled: false,
						id: 'shadowfrost-option',
						identifier: '',
						label: 'Shadowfrost',
						predicate: {},
						priority: 1,
						target: 'spell',
						tieredOnly: false,
						singleTargetOnly: false,
						schools: [],
						spells: ['cryosleep', 'rimeblades'],
						kind: 'tempHp',
						spendMode: 'fixed',
						amount: '10',
						min: '1',
						max: '1',
						beyond: 'notAllowed',
						chargePoolIdentifier: '',
						actionDelta: 0,
						actionMinimum: 0,
						rangePerMana: 0,
						cardNote: '',
						damageTypes: [],
						manaDelta: 0,
						manaMinimum: 0,
						freeCopy: false,
						replacesSpellCost: true,
						manaSet: null,
						effectId: '',
						picks: [],
					},
				],
			},
		},
		{
			snapshotId: `${FEATURE}DV7ZXRiXNA6VHEGw`,
			name: 'Enveloped by the Master',
			type: 'feature',
			classIdentifier: 'shadowmancer',
			old: {
				'system.rules': [
					{
						type: 'resourceCost',
						disabled: false,
						id: 'enveloped-by-the-master-cost',
						identifier: '',
						label: 'Enveloped by the Master',
						predicate: {},
						priority: 1,
						kind: 'wounds',
						spendMode: 'fixed',
						amount: '1d4',
						min: '1',
						max: '1',
						beyond: 'allowed',
					},
				],
			},
		},
		{
			snapshotId: `${FEATURE}m3KpIGtU5NakzDIe`,
			name: "We'll ALL Burn!",
			type: 'feature',
			classIdentifier: 'shadowmancer',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${FEATURE}6MKHrimUWBWolZaX`,
			name: 'Opportunistic Snark',
			type: 'feature',
			classIdentifier: 'songweaver',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${FEATURE}0mllwocnYaQk80P2`,
			name: 'Stormborn (2)',
			type: 'feature',
			classIdentifier: 'stormshifter',
			old: {
				'system.rules': [
					{
						disabled: false,
						identifier: '',
						predicate: {},
						priority: 1,
						chargePoolIdentifier: 'beastshift',
						chargeCost: 1,
						type: 'maxDamage',
						id: 'p8okGDnuRuS92SKT',
						label: 'Stormborn',
						use: 'damage',
						schools: ['wind'],
						givesCrit: true,
						tempHpChoice: false,
					},
					{
						type: 'useItemFree',
						disabled: false,
						id: '3J2JpZ3GmOeQ1oGd',
						identifier: '',
						label: 'Stormborn (2)',
						predicate: {
							$or: [
								'self:form:beastshift',
								'self:form:fearsome-beast',
								'self:form:beast-of-the-pack',
								'self:form:beast-of-nightmares',
							],
						},
						priority: 1,
						uses: 'spell',
						itemIdentifier: '',
						items: [],
						spellTiers: { lowest: 0, highest: 0 },
						triggers: ['onEndTransformation'],
						how: 'button',
						manaAtLeast: 0,
						freeOf: ['uses', 'mana'],
						upcast: false,
						againstQuarry: false,
						tieredSpellsOnly: false,
						sameRollMode: false,
						chargePoolIdentifier: '',
						noTempHp: false,
						chooseOne: '',
						cardText: '',
					},
				],
			},
		},
		{
			snapshotId: `${FEATURE}Oe92DhOh8723kzob`,
			name: 'Raging Tempest',
			type: 'feature',
			classIdentifier: 'stormshifter',
			old: {
				'system.rules': [
					{
						type: 'useItemFree',
						disabled: false,
						id: 'raging-tempest',
						identifier: '',
						label: 'Raging Tempest',
						predicate: {},
						priority: 1,
						uses: 'spell',
						itemIdentifier: '',
						items: [],
						spellTiers: { lowest: 0, highest: 0 },
						triggers: ['onCrit'],
						how: 'button',
						manaAtLeast: 0,
						freeOf: ['uses', 'mana'],
						upcast: false,
						againstQuarry: false,
						tieredSpellsOnly: true,
						sameRollMode: true,
						chargePoolIdentifier: '',
						noTempHp: false,
						chooseOne: '',
						cardText: 'From a school you know and have not cast from this turn',
					},
				],
			},
		},
		{
			snapshotId: `${MAGIC_ITEM}a3o7lwcgyoazlGxe`,
			name: 'Hex Hand',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}aeNiTKD4AAQzFjAJ`,
			name: 'Wand - Cantrip',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}KkeqszfprFAuSVYN`,
			name: 'Wand - Tier 1',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}GDNw0AMyBf5KQmQC`,
			name: 'Wand - Tier 2',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}AP56MrWHEb5Oxni1`,
			name: 'Wand - Tier 3',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}CunPmo9fX8bi1iXV`,
			name: 'Wand - Tier 4',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}oMXEovP0HcE2pslu`,
			name: 'Wand - Tier 5',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}AaAGxN16nlhz2TG3`,
			name: 'Wand - Tier 6',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}yEmt39lpNbZl7Hxb`,
			name: 'Wand - Tier 7',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}uPSr7nVsFJBxFXcZ`,
			name: 'Wand - Tier 8',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}WQV4jXmnGvRJZTsx`,
			name: 'Wand - Tier 9',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}kXytTrvhKd0HYiMw`,
			name: "Elderwyrm's Majesty",
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}ZW2AEWMDXWomDLXU`,
			name: 'Heartwood, Splinter of the Tree of Life',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}bR2a2h5E66PlKUuq`,
			name: 'Wand of Barrier of Wind',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}IwuNoIFhINDZmrGg`,
			name: 'Wand of Dread Visage',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}6IlvlUzYK4TUy4Eu`,
			name: 'Wand of Firestep',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}xk3YG0WdGuzb432h`,
			name: 'Wand of Fly',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}y70OMkEOcgGoof4Z`,
			name: 'Wand of Glacier Strike',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}yigWacRAsbiWexnC`,
			name: 'Wand of Ride the Lightning',
			type: 'object',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${MAGIC_ITEM}D70H7d2eYhRI75Iq`,
			name: 'Wand of Sacrifice',
			type: 'object',
			old: { 'system.rules': [] },
		},
	];
}

export { Migration117SpellGrantsContent };
