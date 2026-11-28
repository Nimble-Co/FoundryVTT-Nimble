import {
	ChecklistMigrationBase,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';
import { isCompendiumId, toInstalledId, toPackSourceId } from '../compendiumSourceId.js';

type Json = Record<string, any>;

const CLASS = 'the-cheat';

const IDS = {
	quickRead: 'U5Xb0btqWcfgUuzS',
	quickReadExamination: '8WW5ZbyVo0W9pskt',
	imOuttaHere: 'e0gtFwx7E4LpFUUs',
	lowBlow: 'b2rb39bzuYTi3kj6',
	leaveNoTrace: 'Yv01NG8ulQHKpeQq',
	professionalSkulker: 'TK1grqUU5J2YGObe',
};

const EXAMINATION_UUID = `${FEATURE_PREFIX}${IDS.quickReadExamination}`;

/** The rules the pack now ships on Quick Read, ids included. */
const QUICK_READ_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'ika18NIlRb9KWZ00',
		identifier: 'quick-read-assess',
		label: 'Quick Read (1/encounter)',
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
				trigger: 'encounterStart',
				mode: 'refresh',
				value: '1',
			},
		],
	},
	{
		type: 'chargeConsumer',
		disabled: false,
		id: 'TKuAtD7XF8C5RHKq',
		identifier: '',
		label: '',
		predicate: {},
		priority: 2,
		poolIdentifier: 'quick-read-assess',
		poolScope: 'item',
		costMode: 'fixed',
		cost: '1',
		maxCost: '',
	},
	{
		type: 'situationalRollMode',
		disabled: false,
		id: 'bGtOAMZviMKzWwIm',
		identifier: '',
		label: 'Using Quick Read to Assess (1/encounter)',
		predicate: {},
		priority: 1,
		value: 1,
		checkType: 'skillCheck',
		saves: [],
		abilities: [],
		skills: ['all'],
	},
	{
		type: 'grantItem',
		disabled: false,
		id: '1B0vQzXIsnbh1Yxj',
		identifier: '',
		label: 'Quick Read (Examination)',
		predicate: {},
		priority: 1,
		allowDuplicate: false,
		inMemoryOnly: false,
		quantity: null,
		uuid: toInstalledId(EXAMINATION_UUID),
	},
];

const FREE_MOVE: Json = {
	id: 'Yj58ZPNVeL0X2oWP',
	type: 'move',
	kind: 'free',
	recipient: 'self',
	distance: 'floor(@speed / 2)',
	distanceBySize: {},
	ignoreDifficultTerrain: false,
	direction: 'any',
	parentContext: null,
	parentNode: null,
};

const LEAVE_NO_TRACE_RULE_ID = 'lyHWwQGcbooGei1a';

/** Lowercased names, for a copy that lost its compendium id. */
const NAMES: Record<keyof typeof IDS, string> = {
	quickRead: 'quick read',
	quickReadExamination: 'quick read (examination)',
	imOuttaHere: "i'm outta here!",
	lowBlow: 'low blow',
	leaveNoTrace: 'leave no trace',
	professionalSkulker: 'professional skulker',
};

/**
 * Brings existing Cheat copies up to what the pack now ships:
 * - Quick Read holds the Assess use, and its owner gets Quick Read (Examination).
 * - Professional Skulker gives advantage on Stealth checks.
 * - Leave No Trace stops from level 11, where Professional Skulker replaces it.
 * - I'm Outta Here! offers a free move of half your speed after Invisible.
 * - Low Blow costs 2 actions.
 *
 * A rule or step is added unless one with its id is there. A predicate or a cost
 * changes only while it still holds the old pack value, so a GM's own edit
 * stands. The new item joins the level-up entry of Quick Read, so a level down removes
 * both. Its id is always the pack id, so the plan and the run agree on it. A pack item
 * that cannot be read throws, so the Migration Report lists the document. A second run
 * changes nothing.
 */
class Migration107CheatReadyLines extends ChecklistMigrationBase {
	static override readonly version = 107;

	override readonly version = Migration107CheatReadyLines.version;

	override readonly title = "Cheat: Quick Read, Professional Skulker, I'm Outta Here! and Low Blow";

	protected override readonly classIdentifier = CLASS;

	protected override readonly passName = 'the Cheat ready lines';

	protected override readonly features: FeatureSpec[] = [
		{
			sourceId: `${FEATURE_PREFIX}${IDS.quickRead}`,
			name: NAMES.quickRead,
			rules: QUICK_READ_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}${IDS.professionalSkulker}`,
			name: NAMES.professionalSkulker,
			rules: [
				{
					type: 'skillRollMode',
					disabled: false,
					id: 'pYZdJ5gIe8fgyPoX',
					identifier: '',
					label: 'Professional Skulker',
					predicate: {},
					priority: 1,
					skills: ['stealth'],
					value: 1,
					mode: 'adjust',
				},
			],
		},
	];

	#examinationSource: Promise<Json> | null = null;

	override async updateActor(source: any): Promise<void> {
		if (source?.type !== 'character' || !Array.isArray(source.items)) return;
		const features = source.items.filter((item: Json) => item?.type === 'feature' && item.system);
		const quickRead = features.find((item: Json) => this.#is(item, 'quickRead'));
		if (!quickRead || features.some((item: Json) => this.#is(item, 'quickReadExamination'))) return;

		if (source.items.some((item: Json) => item?._id === IDS.quickReadExamination)) return;

		const added = foundry.utils.deepClone(await this.#examination());
		added._id = IDS.quickReadExamination;
		added._stats = { ...added._stats, compendiumSource: toInstalledId(EXAMINATION_UUID) };
		source.items.push(added);

		const history = source.system?.levelUpHistory;
		const entry = Array.isArray(history)
			? history.find((row: Json) => row?.grantedFeatureIds?.includes(quickRead._id))
			: undefined;
		entry?.grantedFeatureIds.push(added._id);
		console.log(`Nimble Migration | ${source.name}: Quick Read (Examination) from Quick Read`);
	}

	/** The pack item's data. Throws when it cannot be read. */
	#examination(): Promise<Json> {
		this.#examinationSource ??= (async () => {
			const doc = (await fromUuid(toInstalledId(EXAMINATION_UUID) as never)) as {
				toObject?: () => Json;
			} | null;
			const data = doc?.toObject?.();
			if (data?.type !== 'feature') throw new Error(`107 could not read ${EXAMINATION_UUID}`);
			return data;
		})();
		return this.#examinationSource;
	}

	override async updateItem(source: any): Promise<void> {
		await super.updateItem(source);
		if (source?.type !== 'feature' || !source.system) return;

		const changed =
			(this.#is(source, 'imOuttaHere') && this.#addFreeMove(source)) ||
			(this.#is(source, 'lowBlow') && this.#setLowBlowCost(source)) ||
			(this.#is(source, 'leaveNoTrace') && this.#gateLeaveNoTrace(source));
		if (changed) console.log(`Nimble Migration | ${source.name}: updated for ${this.passName}`);
	}

	#is(source: any, key: keyof typeof IDS): boolean {
		const sourceId = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(sourceId)) return sourceId === `${FEATURE_PREFIX}${IDS[key]}`;

		const name = typeof source.name === 'string' ? source.name.trim().toLowerCase() : '';
		return name === NAMES[key] && source.system.class === CLASS;
	}

	#addFreeMove(source: any): boolean {
		const steps = source.system.activation?.effects;
		if (!Array.isArray(steps)) return false;
		if (steps.some((step: Json) => step?.id === FREE_MOVE.id || step?.type === 'move')) {
			return false;
		}

		steps.push(foundry.utils.deepClone(FREE_MOVE));
		return true;
	}

	#setLowBlowCost(source: any): boolean {
		const cost = source.system.activation?.cost;
		if (!cost || cost.type !== 'none' || Number(cost.quantity) !== 1) return false;
		if (cost.details || cost.isReaction) return false;

		cost.type = 'action';
		cost.quantity = 2;
		return true;
	}

	#gateLeaveNoTrace(source: any): boolean {
		const rules = source.system.rules;
		if (!Array.isArray(rules)) return false;
		const rule = rules.find((entry: Json) => entry?.id === LEAVE_NO_TRACE_RULE_ID);
		const predicate = rule?.predicate;
		if (!predicate || Object.keys(predicate).length !== 1 || predicate.self !== 'fullHp') {
			return false;
		}

		predicate.level = { max: 10 };
		return true;
	}
}

export { Migration107CheatReadyLines };
