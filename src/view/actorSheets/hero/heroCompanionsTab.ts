import type { CompanionLike } from '#utils/companions/companionLike.js';
import type { ActiveSummonLike } from '#utils/summons/activeSummonLike.js';
import describeSummonRules from '#utils/summons/describeSummonRules.js';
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
	/** shown in edit mode */
	create: { label: string; intent: HeroIntent };
	/** how to link an actor the world already has */
	linkHint: string;
	empty: string | null;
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
	const { localize, format } = context;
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
			rows: summons.map((summon) => ({
				id: summon.identifier || summon.source,
				name: summon.source,
				img: '',
				subtitle:
					summon.resolvedMax === null
						? localize('NIMBLE.summons.noCap')
						: format('NIMBLE.summons.cap', { count: String(summon.resolvedMax) }),
				count: null,
				facts: describeSummonRules(summon.rules, summon.resolvedMax).map((line) => ({
					label: line.label,
					value: line.value,
					asksGm: line.asksGm,
				})),
				actions: [],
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
		linkHint: localize(`${COMP}.linkHint`),
		empty: groups.length ? null : localize(`${COMP}.none`),
	};
}
