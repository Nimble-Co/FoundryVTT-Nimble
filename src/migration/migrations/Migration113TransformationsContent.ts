import {
	isCompendiumId,
	SNAPSHOT_PREFIX,
	toInstalledId,
	toPackSourceId,
	toSnapshotId,
} from '../compendiumSourceId.js';
import { MigrationBase, type MigrationKind } from '../MigrationBase.js';

type Json = Record<string, unknown>;

interface PackDocument {
	/** The pack and id, after `Compendium.nimble.`. */
	packId: string;
	/** Lowercased, for a copy with no compendium id. */
	name: string;
	type: string;
	classIdentifier?: string;
	/** Each changed field, by path, with the value an untouched copy holds. */
	old: Record<string, unknown>;
}

// Generated from `git diff b433116a1 -- packs`: each changed pack document and the old value of each changed field.
const PACK_ITEMS: PackDocument[] = [
	{
		packId: 'nimble-class-features.Item.0AOfYzkPdS9fS8E0',
		name: 'beast of the sea',
		type: 'feature',
		old: {
			effects: [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.72m96ZVqFW6DeB08',
		name: 'climber',
		type: 'feature',
		old: {
			effects: [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.eRLfdfYqRFM1hJGt',
		name: 'earthwalker',
		type: 'feature',
		old: {
			effects: [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.sBkJM9PbEaS2JDXy',
		name: 'fleet footed',
		type: 'feature',
		old: {
			effects: [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.28Zm9O2n3dM7dHWU',
		name: 'keen senses',
		type: 'feature',
		old: {
			effects: [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.YpD4LhH2PfOOHGjk',
		name: 'leader of the pack',
		type: 'feature',
		old: {
			effects: [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.gNZFAROwLFTLjmuO',
		name: 'phasebeast',
		type: 'feature',
		old: {
			effects: [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.h4L7uKBSoElThOrK',
		name: 'prehensile tail',
		type: 'feature',
		old: {
			effects: [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.JNuZ28Xj5oBFhkEr',
		name: 'winged',
		type: 'feature',
		old: {
			effects: [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.qFGSdrw0ZItRK00x',
		name: 'beast of nightmares',
		type: 'feature',
		old: {
			effects: [
				{
					_id: 'b3LE6GHrQIKJltSQ',
					name: 'Silent But Deadly',
					img: 'icons/creatures/invertebrates/spider-skull-green.webp',
					type: 'nimble',
					system: {
						changes: [],
						rules: [],
						lastsUntil: [
							{
								kind: 'event',
								boundary: null,
								clock: null,
								span: null,
								value: null,
								units: null,
								who: 'holder',
								event: 'attack',
								effectName: '',
							},
							{
								kind: 'event',
								boundary: null,
								clock: null,
								span: null,
								value: null,
								units: null,
								who: 'holder',
								event: 'zeroHp',
								effectName: '',
							},
							{
								kind: 'event',
								boundary: null,
								clock: null,
								span: null,
								value: null,
								units: null,
								who: 'holder',
								event: 'castSpell',
								effectName: '',
							},
							{
								kind: 'event',
								boundary: null,
								clock: null,
								span: null,
								value: null,
								units: null,
								who: 'holder',
								event: 'takeDamage',
								effectName: '',
							},
						],
						escape: {
							dc: '',
							saves: ['strength', 'dexterity'],
						},
						tempHp: null,
						minor: false,
					},
					description:
						'Attackers cannot target you until you become conspicuous (for example, seen transforming or attacking).',
					disabled: false,
					origin: null,
					transfer: false,
					statuses: [],
					flags: {},
					folder: null,
				},
			],
			'system.activation.effects': [
				{
					id: 'AWSYzThdL6TwwAXN',
					type: 'applyEffect',
					effectId: 'b3LE6GHrQIKJltSQ',
					recipient: 'self',
					tempHealingNodeId: null,
					parentContext: null,
					parentNode: null,
				},
			],
			'system.rules': [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.bQW0Iy4BSeXNRD2x',
		name: 'beast of the pack',
		type: 'feature',
		old: {
			effects: [],
			'system.activation.effects': [],
			'system.rules': [
				{
					type: 'resourceCost',
					disabled: false,
					id: 'supercharge-cost',
					identifier: '',
					label: 'Supercharge',
					predicate: {},
					priority: 1,
					kind: 'mana',
					spendMode: 'variable',
					amount: '0',
					min: '0',
					max: '@will',
					beyond: 'notAllowed',
				},
			],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.tZkAluN0peHdleIx',
		name: 'fearsome beast',
		type: 'feature',
		old: {
			effects: [],
			'system.activation.effects': [],
			'system.rules': [
				{
					type: 'reroll',
					disabled: false,
					id: 'wY3SJTfKWw7Ga3px',
					identifier: '',
					label: 'Fearsome',
					predicate: {},
					priority: 1,
					suppressActivationCard: 'auto',
					rolls: ['attack'],
					saves: [],
					skills: [],
					abilities: [],
					keep: 'ownerChooses',
					usedBy: 'target',
					outcome: 'always',
					attackDelivery: 'any',
					chargePoolIdentifier: '',
					chargeCost: 1,
					manaCost: 1,
					woundCost: 0,
					heroicReaction: '',
					rollModeChange: 0,
					primaryDieBonus: 0,
					extraDamage: '',
					automatic: false,
					discardedCritTriggers: false,
					oncePerRoll: true,
				},
				{
					type: 'defendOption',
					disabled: false,
					id: 'nryMD4SgvPmMNR2s',
					identifier: '',
					label: 'Fearsome',
					predicate: {},
					priority: 2,
					way: 'withDefend',
					attackDelivery: 'any',
					outcome: 'none',
					armorBonus: '',
					useReroll: true,
					alsoInterpose: true,
					attackerEffectId: '',
					reminder: '',
					useItem: false,
					withInterpose: false,
					wholeRound: false,
					range: 2,
					chargePoolIdentifier: '',
					chargeCost: 1,
					actionCost: 0,
					manaCost: 0,
					woundCost: 0,
				},
			],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.TJoFoLKdKZQ5T2qb',
		name: 'archdruid',
		type: 'feature',
		old: {
			'system.rules': [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.lerWY2A6JkebdDFf',
		name: 'beastshift',
		type: 'feature',
		old: {
			effects: [
				{
					_id: 'UGH9aoRlew2qPKoT',
					name: 'Beastshift',
					img: 'icons/creatures/birds/corvid-watchful-glowing-green.webp',
					type: 'nimble',
					system: {
						changes: [],
						rules: [],
						lastsUntil: [
							{
								kind: 'event',
								boundary: null,
								clock: null,
								span: null,
								value: null,
								units: null,
								who: 'holder',
								event: 'zeroHp',
								effectName: '',
							},
							{
								kind: 'event',
								boundary: null,
								clock: null,
								span: null,
								value: null,
								units: null,
								who: 'holder',
								event: 'castSpell',
								effectName: '',
							},
						],
						escape: {
							dc: '',
							saves: ['strength', 'dexterity'],
						},
						tempHp: null,
						minor: false,
					},
					description:
						'You are a harmless beast (squirrel, pigeon, etc.) and can speak with animals.',
					disabled: false,
					origin: null,
					transfer: false,
					statuses: [],
					flags: {},
					folder: null,
				},
			],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.0mllwocnYaQk80P2',
		name: 'stormborn (2)',
		type: 'feature',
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
			],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.zwUQKK1sZgMlm2wE',
		name: 'master of forms (2)',
		type: 'feature',
		old: {
			'system.levelUpOptions': [],
			'system.rules': [
				{
					type: 'modifyPool',
					disabled: false,
					id: 'masterOfForms2Pl',
					identifier: '',
					label: 'Master of Forms (2)',
					predicate: {},
					priority: 1,
					poolType: 'charge',
					poolIdentifier: 'beastshift',
					dieSize: null,
					maxDelta: '+2',
				},
			],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.vx5GzoAq1L5Xl5fL',
		name: 'master of forms',
		type: 'feature',
		old: {
			'system.rules': [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.zkVpSIg1YMBM8yWN',
		name: 'storm wake',
		type: 'feature',
		old: {
			'system.activation.effects': [],
			'system.rules': [
				{
					type: 'resourceCost',
					disabled: false,
					id: 'storm-wake-cost',
					identifier: '',
					label: 'Storm Wake',
					predicate: {},
					priority: 1,
					kind: 'mana',
					spendMode: 'fixed',
					amount: '3',
					min: '1',
					max: '1',
					beyond: 'notAllowed',
				},
			],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.CM5up52Yg2TLDZKa',
		name: 'swiftshift',
		type: 'feature',
		old: {
			'system.activation.effects': [],
			'system.rules': [
				{
					type: 'resourceCost',
					disabled: false,
					id: 'swiftshift-cost',
					identifier: '',
					label: 'Swiftshift',
					predicate: {},
					priority: 1,
					kind: 'mana',
					spendMode: 'fixed',
					amount: '1',
					min: '1',
					max: '1',
					beyond: 'notAllowed',
				},
			],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.xcmchy0Pn48UJoph',
		name: 'venomous gaze',
		type: 'feature',
		old: {
			'system.activation.effects': [],
			'system.rules': [
				{
					type: 'resourceCost',
					disabled: false,
					id: 'venomous-gaze-cost',
					identifier: '',
					label: 'Venomous Gaze',
					predicate: {},
					priority: 1,
					kind: 'mana',
					spendMode: 'fixed',
					amount: '2',
					min: '1',
					max: '1',
					beyond: 'notAllowed',
				},
			],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.RXTu7ntZOw8otv2t',
		name: 'windborne protector',
		type: 'feature',
		old: {
			'system.rules': [
				{
					type: 'chargePool',
					disabled: false,
					id: 'fIEaN6Yjhx9LAsqx',
					identifier: 'windborne-protector',
					label: 'Windborne Protector (1/encounter)',
					predicate: {},
					priority: 1,
					scope: 'item',
					max: '1',
					dieSize: null,
					initial: 'max',
					hidden: false,
					showAsResource: false,
					recoveries: [
						{
							trigger: 'encounterEnd',
							mode: 'refresh',
							value: '1',
						},
					],
				},
				{
					type: 'defendOption',
					disabled: false,
					id: '96SZke2oF2L2FVGu',
					identifier: '',
					label: 'Windborne Protector',
					predicate: {},
					priority: 2,
					way: 'freeDefend',
					attackDelivery: 'any',
					outcome: 'none',
					armorBonus: '',
					useReroll: false,
					attackerEffectId: '',
					reminder: 'Shift into a Fearsome Beast; you may Interpose from up to 12 spaces away.',
					useItem: false,
					withInterpose: true,
					wholeRound: false,
					range: 2,
					chargePoolIdentifier: 'windborne-protector',
					chargeCost: 1,
					actionCost: 0,
					manaCost: 2,
					woundCost: 0,
				},
			],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.7OPXz36VfeqJlc6G',
		name: 'creature of the fey',
		type: 'feature',
		old: {
			'system.rules': [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-class-features.Item.Oe92DhOh8723kzob',
		name: 'raging tempest',
		type: 'feature',
		old: {
			'system.rules': [],
		},
		classIdentifier: 'stormshifter',
	},
	{
		packId: 'nimble-magic-items.Item.oONPSYQXXzEiVaT9',
		name: 'phoenix helm',
		type: 'object',
		old: {
			'system.description.public':
				'<p><strong>Rarity:</strong> Legendary</p><hr><p>On Death: You are reborn as a golden fiery phoenix. Enemies within 6 spaces take [[/r (@level)d10]]{LVL d10} fire damage on a failed DC 10+KEY DEX save (half on save). Gain the following stats and abilities:</p><ul><li><p>Gain a fly speed of 10, 10 Armor, and 10\u00d7LVL HP.</p></li><li><p>Creatures that touch you take LVL fire damage.</p></li><li><p><strong>Fiery Talons:</strong> 1 Action, [[/r 1d10+@level]]{1d10+LVL} damage.</p></li></ul><p>After 10 minutes, this form ends, the helm is no more and you return with 0 HP and all but 1 round.</p>',
		},
	},
	{
		packId: 'nimble-spells.Item.Iz0S3otichUrGSfH',
		name: 'dragonform',
		type: 'spell',
		old: {
			'system.activation.duration': {
				details: '',
				quantity: 1,
				type: 'minute',
			},
		},
	},
];

const PACK_ACTORS: PackDocument[] = [
	{
		packId: 'nimble-monsters.Actor.SM6NlZaQdKqFN2AD',
		name: 'goblin ratrider',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.w9gh6oGZ8508YMAN',
		name: 'blue drake',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.w464OFhPTQGwLFZp',
		name: 'bulette',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.7MDFdUO1qqBTbTsv',
		name: 'griffon',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.cNbaLrHdwnwnMMmY',
		name: 'hill giant',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.GyeeUOjzK5XBnBzl',
		name: 'roc',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.3Mjt8kR69rjVizwW',
		name: 'troll',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.CnjRxzi5UaRzrObt',
		name: 'worg',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.x0Tx67Oc0vwkZwS6',
		name: 'specter',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.7n6nZkTZP6LwALlo',
		name: 'wraith',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.iee2AYLgQjRieoEI',
		name: 'cloaker',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.lQ83gZRlm3bTgsbp',
		name: 'great worm',
		type: 'npc',
		old: {
			'system.attributes.movement': {
				burrow: 0,
				climb: 0,
				fly: 0,
				swim: 0,
				walk: 6,
			},
		},
	},
	{
		packId: 'nimble-monsters.Actor.xx6ELqMvhFA8qVfN',
		name: 'rat swarm',
		type: 'minion',
		old: {
			'system.attributes.sizeCategory': 'small',
		},
	},
];

const snapshotIdOf = (document: PackDocument) => `${SNAPSHOT_PREFIX}${document.packId}`;

const bySnapshotId = (documents: PackDocument[]) =>
	new Map(documents.map((document) => [snapshotIdOf(document), document]));

const ITEMS_BY_SNAPSHOT_ID = bySnapshotId(PACK_ITEMS);

const ACTORS_BY_SNAPSHOT_ID = bySnapshotId(PACK_ACTORS);

/** A copy with no compendium id needs old data that is more than empty defaults, or a homebrew item could match by its name. */
const NAME_MATCHABLE_ITEMS = PACK_ITEMS.filter((document) =>
	Object.values(document.old).some((value) => !isEmpty(value)),
);

function isRecord(value: unknown): value is Json {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isEmpty(value: unknown): boolean {
	if (Array.isArray(value)) return value.length === 0;
	if (isRecord(value)) return Object.keys(value).length === 0;
	return value === '' || value === null || value === undefined;
}

function nameOf(source: Json): string {
	return typeof source.name === 'string' ? source.name.trim().toLowerCase() : '';
}

/** The value with its object keys in order, so two values compare by content. */
function canonical(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonical);
	if (isRecord(value)) {
		return Object.fromEntries(
			Object.keys(value)
				.sort()
				.map((key) => [key, canonical(value[key])]),
		);
	}
	return value;
}

/**
 * Item effects as the data model stores them. A copy holds the defaults that Foundry fills in, and
 * the old pack data does not, so both are cleaned before they are compared.
 */
function cleanEffects(value: unknown): unknown {
	if (!Array.isArray(value)) return value;
	return value.map((effect) => {
		const data = ActiveEffect.implementation.cleanData(foundry.utils.deepClone(effect)) as Json;
		delete data._stats;
		delete data.sort;
		return data;
	});
}

function comparable(path: string, value: unknown): unknown {
	return canonical(path === 'effects' ? cleanEffects(value) : value);
}

function sameContent(path: string, a: unknown, b: unknown): boolean {
	return JSON.stringify(comparable(path, a)) === JSON.stringify(comparable(path, b));
}

/**
 * Gives each copy of a pack document that the transformation work changed the new pack value of
 * each changed field: the Stormshifter's Beastshift, forms, boons and circle features, the monster
 * speeds, the Rat Swarm's size, the Phoenix Helm and Dragonform. A copy changes only when every
 * changed field still holds the old pack value, so a copy with a hand edit stays as it is, and a
 * second run changes nothing. Charges and other player state live elsewhere and stay.
 *
 * An item copy is matched by its compendium id. With no compendium id, it is matched by its name,
 * type and class, and only when its old data is more than empty defaults. A monster is matched by
 * its compendium id only. Effects already on an actor are not touched. A pack document that cannot
 * be read, or that lacks a changed field, throws, so the Migration Report lists the copy.
 */
class Migration113TransformationsContent extends MigrationBase {
	static override readonly version = 113;

	override readonly version = Migration113TransformationsContent.version;

	override readonly title = 'Transformations content';

	override readonly kind: MigrationKind = 'content';

	#packSources = new Map<string, Promise<Json>>();

	override async updateActor(source: any): Promise<void> {
		if (!isRecord(source) || !isRecord(source.system)) return;
		const sourceId = toSnapshotId(this.getSourceId(source));
		const document = sourceId ? ACTORS_BY_SNAPSHOT_ID.get(sourceId) : undefined;
		if (document) await this.#refresh(source, document);
	}

	override async updateItem(source: any): Promise<void> {
		if (!isRecord(source) || !isRecord(source.system)) return;
		const document = this.#matchItem(source);
		if (document) await this.#refresh(source, document);
	}

	#matchItem(source: Json): PackDocument | undefined {
		const sourceId = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(sourceId)) return ITEMS_BY_SNAPSHOT_ID.get(sourceId as string);
		const name = nameOf(source);
		const classIdentifier = (source.system as Json).class;
		return NAME_MATCHABLE_ITEMS.find(
			(document) =>
				document.name === name &&
				document.type === source.type &&
				(document.classIdentifier === undefined || document.classIdentifier === classIdentifier),
		);
	}

	async #refresh(source: Json, document: PackDocument): Promise<void> {
		if (source.type !== document.type) return;
		const paths = Object.keys(document.old);
		const stillOld = (path: string) =>
			sameContent(path, foundry.utils.getProperty(source, path), document.old[path]);
		if (!paths.every(stillOld)) return;

		const snapshotId = snapshotIdOf(document);
		const pack = await this.#packSource(snapshotId);
		const values = paths.map((path) => foundry.utils.getProperty(pack, path));
		const missing = paths.find((_, index) => values[index] === undefined);
		if (missing) throw new Error(`113: ${snapshotId} has no ${missing}`);
		paths.forEach((path, index) => {
			foundry.utils.setProperty(source, path, foundry.utils.deepClone(values[index]));
		});
		console.log(`Nimble Migration | ${source.name}: new pack ${paths.join(', ')}`);
	}

	/** The pack document's data. Throws when it cannot be read. */
	#packSource(uuid: string): Promise<Json> {
		let found = this.#packSources.get(uuid);
		if (!found) {
			found = (async () => {
				const doc = (await fromUuid(toInstalledId(uuid) as never)) as {
					toObject?: () => unknown;
				} | null;
				const data = typeof doc?.toObject === 'function' ? doc.toObject() : null;
				if (!isRecord(data)) throw new Error(`113 could not read ${uuid}`);
				return data;
			})();
			this.#packSources.set(uuid, found);
		}
		return found;
	}
}

export { Migration113TransformationsContent };
