import type { CompanionLike } from '#utils/companions/companionLike.js';
import { CARD_SELF_READER, describeLastsUntil } from '#utils/lastsUntil/describeLastsUntil.js';
import { hasPredicate, type Moment } from '#utils/lastsUntil/momentReached.js';
import type { ActiveSummonLike } from '#utils/summons/activeSummonLike.js';
import describeSummonRules from '#utils/summons/describeSummonRules.js';
import { summonImageOf } from '#utils/summons/summonImage.js';
import type { SummonDefinition, SummonRules } from '#utils/summons/summonRules.js';
import { placeOf } from '../shared/placeOf.ts';
import { commandRows } from './commandRows.ts';
import type { HeroIntent } from './heroIntent.ts';
import { type HeroRowView, itemRow } from './heroRows.ts';
import type { HeroActorLike, HeroSheetContext } from './heroSource.ts';
import { nearbyOfferRow } from './nearbyOfferRow.ts';
import {
	companionFeatureRow,
	isPermanentCompanion,
	permanentCompanions,
} from './permanentCompanions.ts';
import { roomToSummon, summonedCount } from './roomToSummon.ts';

const COMP = 'NIMBLE.actorSheet.hero.companions';

export interface CompanionFact {
	label: string;
	value: string;
	/** the feature states no answer, so the table decides */
	asksGm?: boolean;
}

export interface CompanionAction {
	id: string;
	label: string;
	icon: string;
	intent: HeroIntent;
}

export interface CompanionRowView {
	id: string;
	name: string;
	img: string;
	editImage?: { label: string; intent: HeroIntent };
	subtitle: string;
	usePools?: ActiveSummonLike['usePools'];
	duration?: string;
	/** how many of this creature are in play, for a row that stands for several */
	count: number | null;
	facts: CompanionFact[];
	actions: CompanionAction[];
	abilities?: HeroRowView[];
	groupHeader?: { label: string; count: number; commands: HeroRowView[]; select: CompanionAction };
}

export interface CompanionGroupView {
	id: string;
	label: string;
	note?: string;
	rows: CompanionRowView[];
}

export interface HeroCompanionsTabView {
	groups: CompanionGroupView[];
	/** makes a new companion actor and links it */
	create: { label: string; intent: HeroIntent };
	/** chooses an actor the world already has and links it */
	link: { label: string; intent: HeroIntent };
	/** dragging an actor onto the list does the same as Link */
	linkHint: string;
	empty: string | null;
}

function durationPhrase(rules: SummonRules, context: HeroSheetContext): string | null {
	const time = rules.endConditions.find(
		(moment) => moment.kind === 'time' && moment.value && moment.units,
	);
	if (time?.value && time.units) {
		const count = time.value === 1 ? 'one' : 'many';
		const key = `NIMBLE.lastsUntilText.units.${time.units}.${count}`;
		return time.value === 1
			? context.localize(key)
			: context.format(key, { value: String(time.value) });
	}
	const endsWithCombat = rules.endConditions.some(
		(moment) => moment.kind === 'event' && moment.event === 'combatEnd',
	);
	if (endsWithCombat) return context.localize('NIMBLE.lastsUntilText.combatEnds');
	const stated = rules.statedEnd.trim();
	return stated || null;
}

function availableSubtitle(
	summon: SummonDefinition,
	actor: HeroActorLike,
	context: HeroSheetContext,
): string {
	const { localize, format } = context;
	const parts: string[] = [];
	if (context.itemState[summon.sourceId]?.gate?.canRepeatSummon)
		parts.push(localize(`${COMP}.summonSpent`));
	if (summon.rules.broughtIn) {
		parts.push(localize(`NIMBLE.rules.summon.broughtIn.${summon.rules.broughtIn}`));
	}
	if (summon.rules.presence) {
		parts.push(localize(`NIMBLE.rules.summon.presence.${summon.rules.presence}`));
	}
	const duration = durationPhrase(summon.rules, context);
	if (duration) parts.push(duration);
	if (summon.resolvedMax !== null) {
		const out = summonedCount(actor, summon.identifier);
		parts.push(
			out > 0
				? format('NIMBLE.summons.left', {
						left: String(summon.resolvedMax - out),
						max: String(summon.resolvedMax),
					})
				: format('NIMBLE.summons.cap', { count: String(summon.resolvedMax) }),
		);
	}
	return parts.join(' · ');
}

/** A cast reserves its places before its tokens land, across all scenes. */
function availableActions(
	summon: SummonDefinition,
	_actor: HeroActorLike,
	context: HeroSheetContext,
): CompanionAction[] {
	if (!summon.sourceId) return [];
	const { localize } = context;
	const summoning: CompanionAction = {
		id: 'summon',
		label: localize(`${COMP}.summon`),
		icon: 'fa-solid fa-wand-sparkles',
		intent: { kind: 'activate', itemId: summon.sourceId },
	};
	const presence = summon.rules.presence;
	if (presence === 'abstracted') return [];

	if (context.itemState[summon.sourceId]?.gate?.canRepeatSummon) {
		return [{ ...summoning, intent: { kind: 'repeatSummon', itemId: summon.sourceId } }];
	}
	if (presence === 'none' || presence === 'optional') {
		return [{ ...summoning, intent: { kind: 'beginSummon', itemId: summon.sourceId } }];
	}
	return [summoning];
}

function summonImage(
	actor: HeroActorLike,
	context: HeroSheetContext,
	identifier: string,
	anchored: boolean,
	name: string,
	fallback: string,
): Pick<CompanionRowView, 'img' | 'editImage'> {
	if (!anchored || !identifier) return { img: fallback };
	const img = summonImageOf(actor.flags.summonImages, identifier) ?? fallback;
	if (!context.canEditSummonImage) return { img };
	return {
		img,
		editImage: {
			label: context.format(`${COMP}.changeImage`, { name }),
			intent: { kind: 'editSummonImage', identifier, current: img },
		},
	};
}

function summonDuration(
	actor: HeroActorLike,
	summon: ActiveSummonLike,
	context: HeroSheetContext,
): string {
	const { localize, format } = context;
	const ends = 'NIMBLE.summons.ends';
	const causes = (summon.usePools ?? [])
		.filter((pool) => pool.dismissWhenEmpty)
		.map((pool) => localize(`${ends}.${pool.unit ?? 'use'}`));
	const other: Moment[] = [];
	for (const moment of summon.endConditions ?? []) {
		if (
			moment.kind === 'event' &&
			(!moment.who || moment.who === 'holder') &&
			!hasPredicate(moment)
		) {
			if (moment.event === 'safeRest' || moment.event === 'fieldRest') {
				causes.push(localize(`${ends}.${moment.event}`));
				continue;
			}
			if (moment.event === 'useAgain') {
				const source = actor.system.summons?.find(
					(rule) => rule.identifier === summon.summonIdentifier,
				);
				const spell = actor.items.some(
					(item) => item.id === source?.sourceId && item.type === 'spell',
				);
				causes.push(
					spell ? localize(`${ends}.recast`) : format(`${ends}.reuse`, { name: summon.sourceName }),
				);
				continue;
			}
		}
		other.push(moment);
	}

	const last = causes.pop();
	const or = causes.length > 1 ? 'or' : 'orWord';
	const events = causes.length
		? causes.join(', ') + localize(`NIMBLE.lastsUntilText.${or}`) + last
		: last;
	return [
		events && format(`${ends}.after`, { events }),
		describeLastsUntil({ moments: other, reader: CARD_SELF_READER, localize, format }),
	]
		.filter(Boolean)
		.join(' · ');
}

function summonRow(
	actor: HeroActorLike,
	summon: ActiveSummonLike,
	context: HeroSheetContext,
	grouped = false,
): CompanionRowView {
	const { localize, format } = context;
	const actions: CompanionAction[] = [];
	const abilities = commandRows(actor, context, { castId: summon.id, grouped });
	for (const ability of summon.nearbyAbilities ?? []) {
		const canUse = actor.nearbyOffers.some((offer) => offer.offerId === ability.offerId);
		abilities.push(nearbyOfferRow(ability, context, { canUse }));
	}
	for (const need of actor.system.summonNeeds ?? []) {
		if (need.summonIdentifier !== summon.summonIdentifier) continue;
		const item = actor.items.find((entry) => entry.id === need.itemId);
		if (!item || item.replacedBy || item.unusable) continue;
		if (item.type !== 'spell' && placeOf(item) === 'passive') continue;
		const ability = itemRow(actor, item, context, { companion: true });
		abilities.push({
			...ability,
			id: `${summon.id}:${item.id}`,
			use:
				ability.use?.kind === 'act'
					? {
							...ability.use,
							intent: { kind: 'useSummonAbility', itemId: item.id, summonId: summon.id },
						}
					: ability.use,
			remove: undefined,
			drag: null,
		});
	}
	if (summon.hasTokens) {
		actions.push({
			id: 'select',
			label: localize(`${COMP}.selectTokens`),
			icon: 'fa-solid fa-crosshairs',
			intent: { kind: 'selectSummonTokens', summonId: summon.id },
		});
	} else if (summon.presence === 'optional') {
		actions.push({
			id: 'place',
			label: localize(`${COMP}.placeToken`),
			icon: 'fa-solid fa-map-pin',
			intent: { kind: 'placeSummon', summonId: summon.id },
		});
	}
	actions.push({
		id: 'dismiss',
		label: localize(`${COMP}.dismiss`),
		icon: 'fa-solid fa-x',
		intent: { kind: 'dismissSummon', summonId: summon.id, name: summon.creatureName },
	});

	return {
		id: summon.id,
		name: summon.creatureName,
		...summonImage(
			actor,
			context,
			summon.summonIdentifier,
			summon.presence === 'anchored',
			summon.creatureName,
			summon.creatureImg,
		),
		subtitle:
			summon.manaSpent !== undefined && summon.manaSpent > 0
				? format('NIMBLE.summons.heals.cost', { mana: String(summon.manaSpent) })
				: format(`${COMP}.summonedBy`, { source: summon.sourceName }),
		usePools: summon.usePools,
		duration: summonDuration(actor, summon, context),
		count: summon.count,
		abilities,
		facts: [],
		actions,
	};
}

/** A linked companion that is an Adventuring Companion belongs to the party, not to one hero. */
const belongsToParty = (companion: CompanionLike) => companion.kind === 'adventuringCompanion';

function companionRow(companion: CompanionLike, context: HeroSheetContext): CompanionRowView {
	const { localize, format } = context;
	const facts: CompanionFact[] = [];
	if (companion.missing) {
		facts.push({ label: localize(`${COMP}.facts.missing`), value: companion.uuid });
	} else {
		if (companion.level) {
			facts.push({ label: localize(`${COMP}.facts.level`), value: companion.level });
		}
		if (companion.hp) {
			facts.push({
				label: localize(`${COMP}.facts.hp`),
				value: `${companion.hp.value}/${companion.hp.max}`,
			});
		}
		if (companion.wounds) {
			facts.push({
				label: localize(`${COMP}.facts.wounds`),
				value: `${companion.wounds.value}/${companion.wounds.max}`,
			});
		}
	}

	const actions: CompanionAction[] = [];
	if (!companion.missing) {
		actions.push({
			id: 'open',
			label: localize(`${COMP}.open`),
			icon: 'fa-solid fa-eye',
			intent: { kind: 'openCompanion', uuid: companion.uuid },
		});
		actions.push(
			companion.onScene
				? {
						id: 'remove',
						label: localize(`${COMP}.removeToken`),
						icon: 'fa-solid fa-circle-minus',
						intent: { kind: 'removeCompanionToken', uuid: companion.uuid },
					}
				: {
						id: 'place',
						label: localize(`${COMP}.placeToken`),
						icon: 'fa-solid fa-map-pin',
						intent: { kind: 'placeCompanion', uuid: companion.uuid },
					},
		);
	}
	actions.push({
		id: 'unlink',
		label: localize(`${COMP}.unlink`),
		icon: 'fa-solid fa-link-slash',
		intent: { kind: 'unlinkCompanion', uuid: companion.uuid },
	});

	const kindLabel = companion.kind
		? localize(`NIMBLE.actorSheet.monster.settings.kinds.${companion.kind}`)
		: localize(`${COMP}.kinds.unknown`);

	return {
		id: companion.uuid,
		name: companion.name,
		img: companion.img,
		subtitle: companion.missing
			? localize(`${COMP}.missingSubtitle`)
			: format(`${COMP}.subtitle`, {
					kind: kindLabel,
					where: localize(`${COMP}.${companion.onScene ? 'onScene' : 'offScene'}`),
				}),
		count: null,
		facts,
		actions,
	};
}

function activeRows(
	actor: HeroActorLike,
	here: ActiveSummonLike[],
	context: HeroSheetContext,
): CompanionRowView[] {
	const rows: CompanionRowView[] = [];
	const grouped = new Set<string>();
	for (const cast of here) {
		if (!cast.hasTokens || !cast.summonIdentifier) {
			rows.push(summonRow(actor, cast, context));
			continue;
		}
		const identifier = cast.summonIdentifier;
		if (grouped.has(identifier)) continue;
		grouped.add(identifier);
		const members = here.filter(
			(entry) => entry.hasTokens && entry.summonIdentifier === identifier,
		);
		const count = members.reduce((sum, member) => sum + member.count, 0);
		for (const [index, member] of members.entries()) {
			const row = summonRow(actor, member, context, members.length > 1);
			if (members.length > 1) {
				row.name = context.format(`${COMP}.numbered`, {
					name: row.name,
					number: String(index + 1),
				});
				if (index === 0) {
					const label =
						identifier === 'shadow-minion'
							? context.localize(`${COMP}.groupNames.shadow-minion`)
							: cast.creatureName;
					row.groupHeader = {
						commands: commandRows(actor, context, { group: identifier }),
						label,
						count,
						select: {
							id: 'selectAll',
							label: context.localize(`${COMP}.selectAll`),
							icon: 'fa-solid fa-crosshairs',
							intent: { kind: 'selectSummonTokens', summonId: members.map((entry) => entry.id) },
						},
					};
				}
			}
			rows.push(row);
		}
	}
	return rows;
}

/**
 * The Companions sub-tab of Features.
 *
 * The groups separate what is in play from what could be: a summon the hero's features can make is
 * a row whether or not the creature is out, so the sheet never hides a feature just because nobody
 * has used it yet.
 */
export function heroCompanionsTab(
	actor: HeroActorLike,
	context: HeroSheetContext,
): HeroCompanionsTabView {
	const { localize } = context;
	const groups: CompanionGroupView[] = [];

	const pending = actor.activeSummons.filter(
		(cast) => cast.pendingCount && (!cast.hasTokens || cast.onThisScene),
	);
	if (pending.length) {
		groups.push({
			id: 'pendingSummons',
			label: localize(`${COMP}.groups.pendingSummons`),
			rows: pending.map((cast) => ({
				id: cast.id,
				name: cast.creatureName,
				img: cast.creatureImg,
				subtitle: cast.adjacentTarget
					? context.format(`${COMP}.adjacentTo`, { name: cast.adjacentTarget })
					: cast.placementRange != null
						? context.format(`${COMP}.fromDeath`, { range: String(cast.placementRange) })
						: cast.sourceName === cast.creatureName
							? localize(`${COMP}.awaitingPlacement`)
							: context.format(`${COMP}.summonedBy`, { source: cast.sourceName }),
				count: cast.pendingCount ?? 0,
				facts: [],
				actions: [
					{
						id: 'place',
						label: localize(`${COMP}.placePending`),
						icon: 'fa-solid fa-map-pin',
						intent: { kind: 'placePendingSummon', summonId: cast.id },
					},
					{
						id: 'dismiss',
						label: localize(`${COMP}.dismiss`),
						icon: 'fa-solid fa-x',
						intent: { kind: 'dismissSummon', summonId: cast.id, name: cast.creatureName },
					},
				],
			})),
		});
	}

	const here = actor.activeSummons.filter((summon) => summon.count > 0 && summon.onThisScene);
	if (here.length) {
		groups.push({
			id: 'activeSummons',
			label: localize(`${COMP}.groups.activeSummons`),
			rows: activeRows(actor, here, context),
		});
	}

	const permanent = permanentCompanions(actor);
	if (permanent.length) {
		groups.push({
			id: 'available',
			label: localize(`${COMP}.groups.available`),
			rows: permanent.map(
				({ summon, label, features, canChooseSize, name, creature, image }, index) => ({
					id: `${summon.sourceId}:${summon.identifier}:${index}`,
					name: name || label,
					...summonImage(actor, context, summon.identifier, true, name || label, image),
					subtitle: [
						name ? label : '',
						creature,
						label !== summon.source ? summon.source : '',
						localize('NIMBLE.rules.summon.broughtIn.permanent'),
					]
						.filter(Boolean)
						.join(' · '),
					count: null,
					facts: [],
					actions: canChooseSize
						? [
								{
									id: 'chooseSize',
									label: localize(`${COMP}.chooseSize`),
									icon: 'fa-solid fa-paw',
									intent: { kind: 'chooseBeastSize', itemId: summon.sourceId },
								},
							]
						: [],
					abilities: features
						.filter((item) => !item.unusable)
						.map((item) => ({
							...companionFeatureRow(actor, item, context, label),
							drag: null,
							remove: undefined,
						})),
				}),
			),
		});
	}

	const summons = (actor.system.summons ?? []).filter((summon) => {
		if (isPermanentCompanion(summon) || !roomToSummon(actor, summon)) return false;
		const gate = context.itemState[summon.sourceId]?.gate;
		if (!gate) return true;
		return gate.canRepeatSummon && summonedCount(actor, summon.identifier) === 0;
	});
	if (summons.length) {
		groups.push({
			id: 'availableToSummon',
			label: localize(`${COMP}.groups.availableToSummon`),
			rows: summons.map((summon, index) => ({
				id: `${summon.sourceId}:${summon.identifier}:${index}`,
				name: summon.source,
				...summonImage(
					actor,
					context,
					summon.identifier,
					summon.rules.presence === 'anchored',
					summon.source,
					summon.sourceImg,
				),
				subtitle: availableSubtitle(summon, actor, context),
				count: null,
				facts: describeSummonRules(summon.rules, summon.resolvedMax)
					.filter((line) => !line.asksGm)
					.map((line) => ({
						label: line.label,
						value: line.value,
						asksGm: line.asksGm,
					})),
				actions: availableActions(summon, actor, context),
			})),
		});
	}

	const party = actor.companions.filter(belongsToParty);
	if (party.length) {
		groups.push({
			id: 'partyCompanions',
			label: localize(`${COMP}.groups.partyCompanions`),
			note: localize(`${COMP}.notes.partyCompanions`),
			rows: party.map((companion) => companionRow(companion, context)),
		});
	}

	const bound = actor.companions.filter((companion) => !belongsToParty(companion));
	if (bound.length) {
		groups.push({
			id: 'petsAndSidekicks',
			label: localize(`${COMP}.groups.petsAndSidekicks`),
			rows: bound.map((companion) => companionRow(companion, context)),
		});
	}

	return {
		groups,
		create: {
			label: localize(`${COMP}.create`),
			intent: { kind: 'createCompanion' },
		},
		link: {
			label: localize(`${COMP}.link`),
			intent: { kind: 'chooseCompanion' },
		},
		linkHint: localize(`${COMP}.linkHint`),
		empty: groups.length ? null : localize(`${COMP}.none`),
	};
}
