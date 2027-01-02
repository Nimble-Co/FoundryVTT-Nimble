import type { CompanionLike } from '#utils/companions/companionLike.js';
import type { ActiveSummonLike } from '#utils/summons/activeSummonLike.js';
import describeSummonRules from '#utils/summons/describeSummonRules.js';
import type { SummonDefinition, SummonRules } from '#utils/summons/summonRules.js';
import type { ItemLike } from '../shared/sheetSource.ts';
import type { HeroIntent } from './heroIntent.ts';
import type { HeroActorLike, HeroSheetContext } from './heroSource.ts';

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
	subtitle: string;
	/** how many of this creature are in play, for a row that stands for several */
	count: number | null;
	facts: CompanionFact[];
	actions: CompanionAction[];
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

const PLAIN_SIZES = new Set(['small', 'medium', 'large']);
const SIZE_IDS = new Set([...PLAIN_SIZES, 'small-swap', 'medium-swap', 'large-swap']);

interface SizeOption {
	id?: string;
	label?: string;
	releases?: unknown;
	rules?: { type?: string; uuid?: string }[];
}

function sizeOptions(item: ItemLike | undefined): SizeOption[] {
	const stored = item?.system.levelUpOptions;
	if (!Array.isArray(stored)) return [];
	return stored.filter((option): option is SizeOption => !!option && typeof option === 'object');
}

function grantUuid(rule: { type?: string; uuid?: string }): string | null {
	return rule.type === 'grantItem' && rule.uuid ? rule.uuid : null;
}

/** The size already on the sheet, preferring the label that does not replace other choices. */
function chosenBeastLabel(actor: HeroActorLike, item: ItemLike | undefined): string | null {
	const options = sizeOptions(item).filter((option) => SIZE_IDS.has(option.id ?? ''));
	const held = new Set(
		actor.items.flatMap((heldItem) =>
			heldItem.compendiumSource ? [heldItem.compendiumSource] : [],
		),
	);
	const matched = options.filter((option) =>
		(option.rules ?? []).some((rule) => {
			const uuid = grantUuid(rule);
			return uuid !== null && held.has(uuid);
		}),
	);
	const plain = matched.find((option) => PLAIN_SIZES.has(option.id ?? '') && !option.releases);
	const chosen = plain ?? matched.find((option) => PLAIN_SIZES.has(option.id ?? '')) ?? matched[0];
	return chosen && typeof chosen.label === 'string' && chosen.label ? chosen.label : null;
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
	if (summon.rules.presence === 'abstracted') {
		const item = actor.items.find((entry) => entry.id === summon.sourceId);
		const size = chosenBeastLabel(actor, item);
		if (size) parts.push(size);
	}
	if (summon.rules.broughtIn) {
		parts.push(localize(`NIMBLE.rules.summon.broughtIn.${summon.rules.broughtIn}`));
	}
	if (summon.rules.presence) {
		parts.push(localize(`NIMBLE.rules.summon.presence.${summon.rules.presence}`));
	}
	const duration = durationPhrase(summon.rules, context);
	if (duration) parts.push(duration);
	if (summon.resolvedMax !== null) {
		parts.push(format('NIMBLE.summons.cap', { count: String(summon.resolvedMax) }));
	}
	return parts.join(' · ');
}

function availableActions(
	summon: SummonDefinition,
	actor: HeroActorLike,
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
	if (presence === 'abstracted') {
		const item = actor.items.find((entry) => entry.id === summon.sourceId);
		if (chosenBeastLabel(actor, item)) return [];
		const canChoose = sizeOptions(item).some((option) => PLAIN_SIZES.has(option.id ?? ''));
		if (!canChoose) return [];
		return [{ ...summoning, intent: { kind: 'chooseBeastSize', itemId: summon.sourceId } }];
	}
	// Friends and optional placement start a cast without dropping a token. That runtime is not
	// on this branch, so the row waits rather than using the feature as an action.
	if (presence === 'none' || presence === 'optional') return [];
	return [summoning];
}

function summonRow(summon: ActiveSummonLike, context: HeroSheetContext): CompanionRowView {
	const { localize, format } = context;

	return {
		id: summon.id,
		name: summon.creatureName,
		img: summon.creatureImg,
		subtitle: summon.onThisScene
			? format(`${COMP}.summonedBy`, { source: summon.sourceName })
			: format(`${COMP}.onScene`, { scene: summon.sceneName || summon.sceneId }),
		count: summon.count,
		facts: [],
		actions: [
			{
				id: 'select',
				label: localize(`${COMP}.selectTokens`),
				icon: 'fa-solid fa-crosshairs',
				intent: { kind: 'selectSummonTokens', summonId: summon.id },
			},
			{
				id: 'dismiss',
				label: localize(`${COMP}.dismiss`),
				icon: 'fa-solid fa-x',
				intent: { kind: 'dismissSummon', summonId: summon.id },
			},
		],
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

	const inPlay = actor.activeSummons.filter((summon) => summon.count > 0);
	const here = inPlay.filter((summon) => summon.onThisScene);
	if (here.length) {
		groups.push({
			id: 'activeSummons',
			label: localize(`${COMP}.groups.activeSummons`),
			rows: here.map((summon) => summonRow(summon, context)),
		});
	}

	const elsewhere = inPlay.filter((summon) => !summon.onThisScene);
	if (elsewhere.length) {
		groups.push({
			id: 'otherScenes',
			label: localize(`${COMP}.groups.otherScenes`),
			note: localize(`${COMP}.notes.otherScenes`),
			rows: elsewhere.map((summon) => summonRow(summon, context)),
		});
	}

	const summons = actor.system.summons ?? [];
	if (summons.length) {
		groups.push({
			id: 'availableToSummon',
			label: localize(`${COMP}.groups.availableToSummon`),
			rows: summons.map((summon, index) => ({
				id: `${summon.sourceId}:${summon.identifier}:${index}`,
				name: summon.source,
				img: summon.sourceImg,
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
