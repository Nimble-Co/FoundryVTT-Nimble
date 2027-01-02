import { createSubscriber } from 'svelte/reactivity';
import type { NimbleBaseActor } from '#documents/actor/base.svelte.js';
import { SYSTEM_ID, systemHookName } from '#system';
import {
	type ActorTransformEffect,
	isOffActorTransform,
} from '#utils/actorTransformation/currentActorTransform.js';
import { getPools, getPoolsForItem } from '#utils/chargePool/chargePoolSync.js';
import collectNearbyOffers from '#utils/companions/collectNearbyOffers.js';
import localize from '#utils/localize.js';
import prepareActorConditions from '#view/dataPreparationHelpers/prepareActorConditions.js';
import {
	buildCreditHtml,
	IMPORT_CREDIT_FLAG,
	type ImportCredit,
} from '../../../import/importCredit.js';
import { localizeAll } from '../shared/configLabels.ts';
import {
	conditionLike,
	EFFECT_HOOKS,
	type EffectDocument,
	effectLike,
	itemLike,
	registerRedrawHooks,
} from '../shared/documentLikes.ts';
import { recoveryOf } from '../shared/poolRecovery.ts';
import { portraitFlags } from '../shared/portrait.ts';
import { sheetActorTransform } from '../shared/sheetActorTransform.ts';
import { watchNearbyOffers } from '../shared/watchNearbyOffers.ts';
import type {
	MonsterActorLike,
	MonsterItemPool,
	MonsterSheetContext,
	MonsterSource,
	MonsterType,
} from './monsterSource.ts';

const REDRAW_HOOKS = [
	systemHookName('chargePool.changed'),
	systemHookName('chargePool.recovered'),
	...EFFECT_HOOKS,
];

type AnyRecord = Record<string, unknown>;

/** The NPC, solo monster or minion document that the sheet shows. */
export type MonsterDocument = NimbleBaseActor & {
	type: MonsterType;
	editMetadata(): Promise<void>;
	configureMovement(): Promise<void>;
};

function strings(values: unknown): string[] {
	return [...((values as Iterable<string> | undefined) ?? [])];
}

/** The plain copy of the monster that the view functions read. */
export function monsterActorLike(actor: MonsterDocument): MonsterActorLike {
	const source = actor.reactive;
	const system = source.system as unknown as AnyRecord & {
		savingThrows: Record<string, { mod?: number; defaultRollMode?: number }>;
		attributes: AnyRecord & { hp: MonsterActorLike['system']['attributes']['hp'] };
		details: AnyRecord;
	};
	const { attributes, details } = system;
	const flags = (source.flags as AnyRecord)[SYSTEM_ID] as AnyRecord | undefined;
	return {
		id: source.id ?? '',
		name: source.name ?? '',
		ownName: source._source.name,
		nearbyOffers: collectNearbyOffers(source as Parameters<typeof collectNearbyOffers>[0]),
		img: source.img ?? '',
		form: sheetActorTransform(source),
		type: source.type as MonsterType,
		system: {
			savingThrows: Object.fromEntries(
				Object.entries(system.savingThrows ?? {}).map(([key, save]) => [
					key,
					{ mod: save?.mod ?? 0, defaultRollMode: save?.defaultRollMode ?? 0 },
				]),
			),
			attributes: {
				hp: { ...attributes.hp },
				armor: String(attributes.armor ?? 'none'),
				movement: { ...(attributes.movement as Record<string, number>) },
				sizeCategory: String(attributes.sizeCategory ?? 'medium'),
				damageResistances: strings(attributes.damageResistances),
				damageImmunities: strings(attributes.damageImmunities),
				damageVulnerabilities: strings(attributes.damageVulnerabilities),
				...(attributes.wounds
					? { wounds: { ...(attributes.wounds as { value: number; max: number }) } }
					: {}),
				...(attributes.hpPerLevel === undefined
					? {}
					: { hpPerLevel: Number(attributes.hpPerLevel) }),
			},
			conditionImmunities: strings(system.conditionImmunities),
			details: {
				level: String(details.level ?? '1'),
				creatureType: String(details.creatureType ?? ''),
				isFlunky: details.isFlunky === true,
				...(details.kind === undefined ? {} : { kind: String(details.kind) }),
			},
			description: String(system.description ?? ''),
			currency: { ...(system.currency as Record<string, number>) },
		},
		flags: {
			...portraitFlags(flags),
			automaticallyExecuteAvailableMacros: flags?.automaticallyExecuteAvailableMacros !== false,
		},
		items: source.items.map((item) => ({
			...itemLike(item),
			sort: (item as unknown as { sort?: number }).sort ?? 0,
		})),
		// item effects live on their item, so `actor.effects` alone would leave them out
		effects: [...actor.allApplicableEffects()]
			.filter((effect) => !isOffActorTransform(effect as unknown as ActorTransformEffect))
			.map((effect) => effectLike(effect as EffectDocument)),
	};
}

function itemPools(actor: MonsterDocument): Record<string, MonsterItemPool[]> {
	const document = actor as unknown as Actor.Implementation;
	const all = getPools(document);
	const byItem: Record<string, MonsterItemPool[]> = {};
	for (const item of actor.items) {
		const pools = getPoolsForItem(document, item.id ?? '', all).map((pool) => ({
			id: pool.id,
			label: pool.label,
			current: pool.current,
			max: pool.max,
			hideMax: pool.hideMax,
			per: recoveryOf((pool.recoveries ?? []).map((entry) => entry.trigger)),
		}));
		if (pools.length) byItem[item.id ?? ''] = pools;
	}
	return byItem;
}

function isEditable(actor: MonsterDocument): boolean {
	if ((actor as unknown as { pack?: string | null }).pack) return false;
	return actor.canUserModify?.(game.user as User.Implementation, 'update') ?? true;
}

export interface MonsterSourceExtras {
	/** the notes, enriched by the Application (enrichment is async) */
	enrichedNotes: () => string;
	/** the descriptions of the items that show their text, enriched by the Application */
	enrichedDescriptions: () => Record<string, string>;
}

/** Builds the plain view-model input of the NPC sheet from `actor.reactive`. */
export function createMonsterSource(actor: MonsterDocument, extras: MonsterSourceExtras) {
	let nearby: ReturnType<typeof collectNearbyOffers> = [];
	const subscribeNearby = createSubscriber((update) =>
		watchNearbyOffers(actor as Parameters<typeof collectNearbyOffers>[0], () => nearby, update),
	);
	const subscribe = createSubscriber((update) => registerRedrawHooks(REDRAW_HOOKS, update));
	const config = CONFIG.NIMBLE as unknown as Record<string, Record<string, string>>;

	return (): MonsterSource => {
		subscribe();
		subscribeNearby();
		const monster = monsterActorLike(actor);
		nearby = monster.nearbyOffers ?? [];
		const flags = (actor.reactive.flags as AnyRecord)[SYSTEM_ID] as AnyRecord | undefined;
		const context: MonsterSheetContext = {
			localize: (key) => localize(key),
			format: (key, data) => localize(key, data),
			editable: isEditable(actor),
			labels: {
				conditions: localizeAll(config.conditions),
				damageTypes: localizeAll(config.damageTypes),
				sizes: localizeAll(config.sizeCategories),
			},
			conditions: prepareActorConditions(actor as unknown as Actor.Implementation, {
				includeInactive: true,
			}).map(conditionLike),
			itemPools: itemPools(actor),
			enrichedNotes: extras.enrichedNotes(),
			enrichedDescriptions: extras.enrichedDescriptions(),
			importCredit: buildCreditHtml(flags?.[IMPORT_CREDIT_FLAG] as ImportCredit | undefined),
		};
		return { actor: monster, context };
	};
}
