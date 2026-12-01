import { isMonsterActorType } from '#documents/actor/monsterActorTypes.js';

/**
 * How an attack reaches its target. `null` is neither melee nor ranged, so a
 * filtered rule never matches it: an activation with no attack type (most
 * spells, consumables, utility features), unless it is a monster attack with
 * no area.
 */
type AttackDelivery = 'melee' | 'ranged' | null;

/** The deliveries a rule can be limited to. `any` also matches an attack with no delivery. */
const ATTACK_DELIVERY_FILTERS = ['any', 'melee', 'ranged'] as const;

/** A rule-side restriction on the deliveries it applies to. */
type AttackDeliveryFilter = (typeof ATTACK_DELIVERY_FILTERS)[number];

/** What an attack is made with, as a rule can limit it. */
const ATTACK_SOURCES = ['any', 'weapon', 'spell'] as const;
type AttackSourceFilter = (typeof ATTACK_SOURCES)[number];

/** `'any'` matches all; else the item's type says weapon or spell. */
function matchesAttackSource(
	filter: AttackSourceFilter | null | undefined,
	item: { type?: string } | null | undefined,
): boolean {
	if (!filter || filter === 'any') return true;
	return (item?.type === 'spell' ? 'spell' : 'weapon') === filter;
}

/** What an attack is made with. Null: neither, as a feature attack with no weapon. */
type AttackSource = Exclude<AttackSourceFilter, 'any'> | null;

/**
 * What an attack with this item is made with. A weapon item, or a weapon the
 * attack chose (an Unarmed Strike too), makes it a weapon attack.
 */
function attackSourceOf(
	item: { type?: string; system?: { objectType?: string } } | null | undefined,
	weaponUuid?: string | null,
): AttackSource {
	if (weaponUuid) return 'weapon';
	if (item?.type === 'spell') return 'spell';
	if (item?.type === 'object' && item.system?.objectType === 'weapon') return 'weapon';
	return null;
}

/** The parts of an activation that say how its attack is delivered. */
interface AttackActivation {
	targets?: { attackType?: string | null } | null;
	acquireTargetsFromTemplate?: boolean | null;
	template?: { shape?: string | null } | null;
}

/** A document, read only for its type: the user or the item of an attack. */
type Typed = { type?: string | null } | null | undefined;

/** The parts of a chat card that say how its attack is delivered. */
interface DeliveryCard {
	activation?: AttackActivation | null;
	/** The type of the item of a feature card. */
	featureType?: string;
}

/**
 * How an attack by `user` with this activation of `item` is delivered. A monster
 * attack with no attack type has Reach 1 (GM 979), so it is melee; a monster area
 * attack with none follows its own rules (Core 1403) and has no delivery. An
 * attack with a monster ability is a monster attack, whoever uses it.
 */
function deliveryOfAttack(
	activation: AttackActivation | null | undefined,
	user: Typed,
	item: Typed,
): AttackDelivery {
	const attackType = activation?.targets?.attackType;
	if (attackType === 'reach') return 'melee';
	if (attackType === 'range') return 'ranged';
	const monsterAttack = item?.type === 'monsterFeature' || isMonsterActorType(user?.type);
	if (attackType || !monsterAttack) return null;
	const area = !!activation?.acquireTargetsFromTemplate && !!activation.template?.shape;
	return area ? null : 'melee';
}

/** How the attack of a card by `user` is delivered. */
function deliveryOfCard(card: DeliveryCard | null | undefined, user: Typed): AttackDelivery {
	return deliveryOfAttack(card?.activation, user, { type: card?.featureType });
}

/**
 * `'any'` (or absent/null) matches any delivery; otherwise the filter must
 * equal the attack's own delivery.
 */
function matchesAttackDelivery(
	filter: AttackDeliveryFilter | null | undefined,
	delivery: AttackDelivery,
): boolean {
	if (filter === null || filter === undefined || filter === 'any') return true;
	return filter === delivery;
}

export {
	ATTACK_SOURCES,
	type AttackSource,
	type AttackSourceFilter,
	attackSourceOf,
	matchesAttackSource,
	ATTACK_DELIVERY_FILTERS,
	deliveryOfAttack,
	deliveryOfCard,
	matchesAttackDelivery,
};
export type { AttackActivation, AttackDelivery, AttackDeliveryFilter, DeliveryCard, Typed };
