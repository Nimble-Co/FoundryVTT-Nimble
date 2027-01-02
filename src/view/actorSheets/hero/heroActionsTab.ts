import type { NearbyOffer } from '#utils/companions/nearbyOffers.js';
import { type EndActorTransformView, endActorTransformView } from '../shared/actorTransformView.ts';
import { placeOf } from '../shared/placeOf.ts';
import { byName } from '../shared/rowOrder.ts';
import type { ItemLike } from '../shared/sheetSource.ts';
import { type UnusableGroupView, unusableGroup } from '../shared/unusableGroup.ts';
import { commandRows } from './commandRows.ts';
import { assessRow, moveRow, reactionRows, unarmedStrikeRow } from './heroicRows.ts';
import { monsterAbilitiesOf, type PlacedAbility } from './heroMonsterAbilities.ts';
import { type HeroRowGroup, type HeroRowView, isEquipped, isWeapon, itemRow } from './heroRows.ts';
import type { HeroActorLike, HeroSheetContext } from './heroSource.ts';
import { splitUnusable } from './heroUnusable.ts';

const ACTIONS = 'NIMBLE.actorSheet.hero.actions';

export interface HeroActionsTabView {
	/** the words of the Show menu */
	showMenu: { label: string; show: string; all: string };
	/** the things that you do on your turn */
	turnGroups: HeroRowGroup[];
	/** the Reactions group */
	reactionGroups: HeroRowGroup[];
	/** in combat when it is not your turn: one column shows the reactions first */
	reactionsFirst: boolean;
	/** while transformed: what the hero cannot use, under both columns */
	unusable: UnusableGroupView<HeroRowView> | null;
}

const isReactionSpell = (spell: ItemLike) => placeOf(spell) === 'reaction';

function shownOutsideCombat(actor: HeroActorLike, item: ItemLike): boolean {
	const summons = actor.system.summons?.filter((summon) => summon.sourceId === item.id);
	if (!summons?.length) return item.type !== 'spell';

	return summons.some(
		({ rules }) =>
			!rules.endConditions.some((end) => end.kind === 'event' && end.event === 'combatEnd'),
	);
}

function hiddenSummonActions(actor: HeroActorLike): Set<string> {
	const hidden = new Set<string>();
	for (const { itemId, summonIdentifier } of actor.system.summonNeeds ?? []) {
		const inPlay = actor.activeSummons.some(
			(cast) => cast.summonIdentifier === summonIdentifier && cast.count > 0,
		);
		if (!inPlay) {
			hidden.add(itemId);
			continue;
		}

		// A single companion's action takes the place of the item that summoned it.
		for (const summon of actor.system.summons ?? []) {
			if (
				summon.identifier === summonIdentifier &&
				summon.resolvedMax === 1 &&
				summon.sourceId !== itemId
			) {
				hidden.add(summon.sourceId);
			}
		}
	}
	return hidden;
}

/**
 * A row for something a nearby creature is offering. It is not one of this hero's items, so it
 * carries the creature's name rather than pretending the hero owns it.
 */
function nearbyOfferRow(offer: NearbyOffer, context: HeroSheetContext): HeroRowView {
	const { localize, format } = context;

	return {
		id: offer.offerId,
		name: offer.name,
		img: offer.img,
		summary: format(`${ACTIONS}.nearbyFrom`, { source: offer.sourceName }),
		cost: { text: localize(`${ACTIONS}.replaces.${offer.replaces}`) },
		use: {
			kind: 'act',
			label: format('NIMBLE.actorSheet.parts.row.use', { name: offer.name }),
			intent: { kind: 'useNearbyOffer', offerId: offer.offerId },
		},
		facts: [],
		choice: null,
		edit: null,
		drag: null,
		fields: [],
	};
}

function reactionsNote(context: HeroSheetContext): string {
	const { combat, localize } = context;
	if (!combat) return localize(`${ACTIONS}.reactionsNote.outOfCombat`);
	return localize(`${ACTIONS}.reactionsNote.${combat.isTurn ? 'yourTurn' : 'notYourTurn'}`);
}

function endActorTransformRow({
	id,
	label,
	hint,
	icon,
	intent,
}: EndActorTransformView): HeroRowView {
	return {
		id,
		name: label,
		icon,
		summary: hint,
		cost: { free: true },
		facts: [],
		use: { kind: 'act', label, intent },
		choice: null,
		edit: null,
		drag: null,
		fields: [],
	};
}

/** The form's own group while transformed, then equipped weapons, Unarmed Strike, the features that act, summoning spells and other spells in combat, the heroic actions and the reactions. Unusable things are in their own group, and a replaced feature is not here. */
export function heroActionsTab(
	actor: HeroActorLike,
	context: HeroSheetContext,
): HeroActionsTabView {
	const { localize, combat } = context;
	const row = (item: ItemLike) => itemRow(actor, item, context);
	const weapons = actor.items.filter(isWeapon);
	const equipped = weapons.filter(isEquipped);
	const usableWeapons = weapons.filter((item) => !item.unusable);
	const hidden = hiddenSummonActions(actor);
	const shown = actor.items.filter(
		(item) =>
			!item.replacedBy && !hidden.has(item.id) && (combat || shownOutsideCombat(actor, item)),
	);
	const actionFeatures = shown.filter(
		(item) => item.type === 'feature' && placeOf(item) === 'action',
	);
	const reactionItems = shown.filter(
		(item) =>
			['feature', 'object', 'monsterFeature'].includes(item.type) && placeOf(item) === 'reaction',
	);
	const monsterActions = monsterAbilitiesOf(actor, 'actions');
	// An attack sequence heads its actions; it costs nothing of its own.
	const abilityRow = ({ item, indent }: PlacedAbility): HeroRowView => {
		const shown = row(item);
		const heading = item.system.subtype === 'attackSequence';
		return {
			...shown,
			cost: heading ? { uses: shown.cost.uses } : shown.cost,
			indent: indent || undefined,
		};
	};
	const spells = shown.filter((item) => item.type === 'spell');

	const endActorTransform = endActorTransformView(actor.form, localize);

	const turnGroups: HeroRowGroup[] = [
		{
			id: 'form',
			label: actor.form?.name ?? '',
			rows: [
				...monsterActions.form.map(abilityRow),
				...(endActorTransform ? [endActorTransformRow(endActorTransform)] : []),
			],
		},
		{
			id: 'weapons',
			label: localize(`${ACTIONS}.groups.weapons`),
			hint:
				usableWeapons.length && !usableWeapons.some(isEquipped)
					? localize(`${ACTIONS}.equipHint`)
					: undefined,
			rows: byName([...equipped.map(row), unarmedStrikeRow(actor, context)]),
		},
		{
			id: 'features',
			label: localize(`${ACTIONS}.groups.features`),
			rows: [
				...byName(actionFeatures.map(row)),
				...monsterActions.others.map(abilityRow),
				...commandRows(actor, context),
			],
		},
		{
			id: 'spells',
			label: localize(`${ACTIONS}.groups.spells`),
			rows: byName(spells.filter((spell) => !isReactionSpell(spell)).map(row)),
		},
		{
			id: 'nearby',
			label: localize(`${ACTIONS}.groups.nearby`),
			note: actor.nearbyOffers.length ? localize(`${ACTIONS}.nearbyNote`) : undefined,
			rows: actor.nearbyOffers.map((offer) => nearbyOfferRow(offer, context)),
		},
		{
			id: 'heroic',
			label: localize(`${ACTIONS}.groups.heroic`),
			rows: byName([assessRow(actor, context), moveRow(actor, context)]),
		},
	].filter((group) => group.id === 'weapons' || group.id === 'heroic' || group.rows.length);
	const reactionGroups: HeroRowGroup[] = [
		{
			id: 'reactions',
			label: localize(`${ACTIONS}.groups.reactions`),
			note: reactionsNote(context),
			now: !!combat && !combat.isTurn,
			rows: byName([
				...reactionRows(actor, context),
				...reactionItems.map(row),
				...spells.filter(isReactionSpell).map(row),
			]),
		},
	];
	const turn = splitUnusable(turnGroups);
	const reactions = splitUnusable(reactionGroups);

	return {
		showMenu: {
			label: localize(`${ACTIONS}.showMenu.label`),
			show: localize(`${ACTIONS}.showMenu.show`),
			all: localize(`${ACTIONS}.showMenu.all`),
		},
		turnGroups: turn.groups,
		reactionGroups: reactions.groups,
		reactionsFirst: !!combat && !combat.isTurn,
		unusable: unusableGroup([...turn.rows, ...reactions.rows], 'actions', actor.form, context),
	};
}
