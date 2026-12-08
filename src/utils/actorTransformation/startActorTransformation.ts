import { SYSTEM_ID } from '#system';
import { SIZE_TO_TOKEN_DIMENSIONS } from '../../import/nimbleNexus/constants.js';
import {
	type ActorTransformAbilities,
	type ActorTransformHpChoices,
	type ActorTransformKeep,
	type ActorTransformKeepAtEnd,
	type ActorTransformLook,
	type ActorTransformNumberChoices,
	DEFAULT_ACTOR_TRANSFORM_ABILITIES,
	DEFAULT_ACTOR_TRANSFORM_HP,
	DEFAULT_ACTOR_TRANSFORM_LOOK,
	DEFAULT_NO_CREATURE_LOOK,
	KEEP_ALL,
	KEEP_ALL_AT_END,
	LOOK_ONLY_NUMBERS,
	NIMBLE_EFFECT_TYPE,
	type NoCreatureLook,
	SPEED_TYPES,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { ACTOR_HP_PATHS } from '../actor/actorHpChangePaths.js';
import { takeBackTempHp } from '../actor/effectTempHp.js';
import { monsterArmorOf } from '../actor/monsterArmorOf.js';
import { preparedMaxHpOption } from '../actor/preparedMaxHpOption.js';
import { effectCardIdOf } from '../damage/damageCard.js';
import localize from '../localize.js';
import { actorTransformAbilities } from './actorTransformAbilities.js';
import { transformations } from './actorTransformationQueue.js';
import {
	type ActorTransformationRefusal,
	actorTransformationRefusal,
} from './actorTransformationRefusal.js';
import { actorTransformChanges, type CreatureCopy } from './actorTransformChanges.js';
import { sendActorTransformEvents } from './actorTransformEvents.js';
import { actorTransformMaxHp, type RollDataHolder } from './actorTransformMaxHp.js';
import type { ActorTransformPart } from './actorTransformPart.js';
import { type AbilitySource, actorTransformPartCopies } from './actorTransformPartCopies.js';
import { ACTOR_TRANSFORM_PART_CREATE } from './actorTransformPartCreate.js';
import { BEFORE_ACTOR_TRANSFORM_FLAG } from './beforeActorTransform.js';
import { chosenFeatureEffects } from './chosenFeatureEffects.js';
import { type CreatureSystem, creatureStats } from './creatureStats.js';
import { currentActorTransform, type FormData } from './currentActorTransform.js';
import { finishEnds, type TransformedActor } from './finishEnds.js';
import { type KeptTempHp, keptTempHp } from './keptTempHp.js';
import { syncTokenSizes } from './syncTokenSizes.js';
import { syncUnlinkedValues } from './syncUnlinkedValues.js';
import { type TokenSize, tokenSizeOf } from './tokenSize.js';
import { valuesBeforeActorTransform } from './valuesBeforeActorTransform.js';

export interface ActorTransformCreature {
	uuid: string;
	type: string;
	toObject(): {
		name: string;
		img?: string | null;
		system: CreatureSystem & { attributes: { sizeCategory: string } };
		items?: AbilitySource[];
	};
	getTokenDocument(): Promise<{ toObject(): TokenSize & Record<string, unknown> }>;
}

export interface TransformingActor extends TransformedActor, RollDataHolder {
	type: string;
	createEmbeddedDocuments(
		type: 'ActiveEffect' | 'Item',
		data: object[],
		options?: object,
	): Promise<ActorTransformPart[] | undefined>;
}

interface ActorTransformChoices {
	/** Null: a Form with no creature, with the look of `none`. */
	creature: ActorTransformCreature | null;
	/** The look of a Form with no creature. */
	none?: NoCreatureLook;
	look?: Partial<ActorTransformLook>;
	/** Without them, a Form keeps the numbers of Look only. */
	numbers?: Partial<ActorTransformNumberChoices>;
	/** The HP of a Form that does not keep the actor's HP. */
	hp?: Partial<ActorTransformHpChoices>;
	/** Without them, each value keeps its current value at the end. */
	keepAtEnd?: Partial<ActorTransformKeepAtEnd>;
	/** Without them, every group is kept. */
	keep?: {
		groups?: Partial<ActorTransformKeep['groups']>;
		items?: ActorTransformKeep['items'];
		always?: ActorTransformKeep['always'];
		never?: ActorTransformKeep['never'];
	};
	/** Without them, the Form gives the creature's Features and Actions. */
	abilities?: Partial<ActorTransformAbilities>;
	/** False: the Form has no End transformation. */
	endable?: boolean;
	/** Items, as an item's effect stores them, that the actor has only in the Form. */
	moreAbilities?: readonly AbilitySource[];
	/** The uuids of the actor's features that the user chose: their effects that are not always on are the Form's. */
	chosenFeatures?: readonly string[];
	/** The data of an item's effect that is this Form: its name, image, origin, Lasts Until, rules and changes. */
	effect?: ActorTransformEffectData;
	/** The create options of the Form's effect. */
	options?: Record<string, unknown>;
	/** The actor uses its own new Form: the current one ends first. */
	change?: boolean;
	/** On a change to another form, the temp HP linked to this Form stay. */
	keepTempHpOnChange?: boolean;
	/** The identifier of the item that gave the Form. A manual Form has none. */
	identifier?: string;
}

/** The data of the effect that holds the Form, before the Form's own parts go in. */
export interface ActorTransformEffectData extends Record<string, unknown> {
	name?: string;
	img?: string | null;
	origin?: string | null;
	system?: Record<string, unknown> & { changes?: object[] };
}

/** The item's effect, with the Form's changes after its own. Its settings for a Form are not copied. */
function actorTransformEffectData(
	effect: ActorTransformEffectData | undefined,
	fallback: { name: string; img: string | null },
	changes: object[],
	form: FormData,
): Record<string, unknown> {
	const { transformation: _settings, form: _form, ...system } = effect?.system ?? {};
	return {
		...effect,
		type: NIMBLE_EFFECT_TYPE,
		name: effect?.name || fallback.name,
		img: effect?.img || fallback.img,
		system: { ...system, changes: [...((system.changes as object[]) ?? []), ...changes], form },
	};
}

/** The stored data, because a creature that is itself transformed has the look of its Form. */
async function copyOf(
	creature: ActorTransformCreature,
): Promise<CreatureCopy & { abilities: AbilitySource[] }> {
	const { name, img, system, items } = creature.toObject();
	const token = (await creature.getTokenDocument()).toObject();
	const stats = creatureStats(system);
	return {
		name,
		img: img ?? null,
		size: system.attributes.sizeCategory,
		token,
		stats,
		// A hero gives no armor and no abilities.
		abilities: stats.armor ? (items ?? []) : [],
	};
}

const NO_STATS: CreatureCopy['stats'] = {
	hp: null,
	armor: null,
	saves: null,
	speeds: Object.fromEntries(
		SPEED_TYPES.map((type) => [type, 0]),
	) as CreatureCopy['stats']['speeds'],
	defenses: null,
};

/** A Form with no creature has only an image and a size; its name is the effect's. */
function noCreatureCopy(
	{ img, size }: NoCreatureLook,
	name: string,
): CreatureCopy & { abilities: AbilitySource[] } {
	const { width, height } = SIZE_TO_TOKEN_DIMENSIONS[size] ?? { width: 1, height: 1 };
	return {
		name,
		img,
		size,
		token: { width, height, depth: 1, texture: img ? { src: img } : {}, ring: {} },
		stats: NO_STATS,
		abilities: [],
	};
}

/**
 * The normal form after a change that failed: the kept temp HP go, as at the end of the old Form.
 * `linked`: the new Form's effect held them, so its end took them back.
 */
async function dropKeptTempHp(
	actor: TransformingActor,
	{ amount, before }: KeptTempHp,
	{ linked }: { linked: boolean },
): Promise<void> {
	if (before !== undefined) await actor.update({ [ACTOR_HP_PATHS.temp]: before });
	else if (!linked) await takeBackTempHp(actor as never, amount);
}

/**
 * Turns `actor` into `creature`, or into no creature. On a change, the current Form ends first.
 * Gives the reason when it cannot, and then changes nothing. When the new Form fails after the
 * current one ended, the actor is in its normal form.
 */
export function startActorTransformation(
	actor: TransformingActor,
	{
		creature,
		look: lookChoices,
		numbers: numberChoices,
		change,
		...choices
	}: ActorTransformChoices,
): Promise<ActorTransformationRefusal | null> {
	return transformations.run(actor.uuid, async () => {
		const refusal = actorTransformationRefusal(actor, creature ?? undefined, { change });
		if (refusal) return refusal;
		const current = currentActorTransform(actor);
		const kept = keptTempHp(actor, current);

		const look = { ...DEFAULT_ACTOR_TRANSFORM_LOOK, ...lookChoices };
		const numbers = { ...LOOK_ONLY_NUMBERS, ...numberChoices };
		const hp = { ...DEFAULT_ACTOR_TRANSFORM_HP, ...choices.hp };
		const keepAtEnd = { ...KEEP_ALL_AT_END, ...choices.keepAtEnd };
		const abilities = { ...DEFAULT_ACTOR_TRANSFORM_ABILITIES, ...choices.abilities };
		const copy = creature
			? await copyOf(creature)
			: noCreatureCopy(
					{ ...DEFAULT_NO_CREATURE_LOOK, ...choices.none },
					choices.effect?.name || localize('NIMBLE.transformation.noCreatureName'),
				);
		const oldActorTransform = current
			? await finishEnds(actor, current.effectId, {
					keepTokenSize: true,
					keepTempHp: !!kept,
					sendEvents: false,
				})
			: null;
		const hasMonsterArmor = !!monsterArmorOf(actor.toObject().system.attributes.armor);
		await finishEnds(actor, null, { keepTokenSize: !!current });
		const maxHp = numbers.hp === 'keep' ? null : actorTransformMaxHp(actor, copy.stats.hp, hp);
		if (maxHp === null) numbers.hp = 'keep';
		const before = valuesBeforeActorTransform(actor, { keepAtEnd, hpKept: maxHp === null });
		if (kept && before.tempHp !== undefined) {
			before.tempHp = kept.before ?? Math.max(0, before.tempHp - kept.amount);
		}
		const form: FormData = {
			creature: { uuid: creature?.uuid ?? '', name: copy.name },
			look,
			tokenSize: tokenSizeOf(copy.token),
			numbers,
			stats: copy.stats,
			hp,
			maxHp,
			keepAtEnd,
			keep: {
				groups: { ...KEEP_ALL.groups, ...choices.keep?.groups },
				items: { ...choices.keep?.items },
				always: [...(choices.keep?.always ?? [])],
				never: [...(choices.keep?.never ?? [])],
			},
			abilities,
			endable: choices.endable !== false,
			keepTempHpOnChange: choices.keepTempHpOnChange === true,
			identifier: choices.identifier ?? '',
		};
		let made: string | null = null;
		const data = actorTransformEffectData(
			choices.effect,
			{ name: localize('NIMBLE.transformation.form', { form: copy.name }), img: copy.img },
			actorTransformChanges(copy, look, numbers, { hasMonsterArmor }),
			form,
		);
		if (kept?.amount) Object.assign(data.system as object, { tempHp: kept.amount });
		try {
			const [effect] =
				(await actor.createEmbeddedDocuments('ActiveEffect', [data], choices.options)) ?? [];
			made = effect?.id ?? null;
			if (made) {
				const record = { ...before, formId: made };
				const updates: Record<string, unknown> = {
					[`flags.${SYSTEM_ID}.${BEFORE_ACTOR_TRANSFORM_FLAG}`]: record,
				};
				if (maxHp !== null) updates[ACTOR_HP_PATHS.value] = maxHp;
				// No diff: the actor of a token shows the record of its base actor.
				await actor.update(updates, { ...preparedMaxHpOption(), diff: false });
				if (!actor.isToken) await syncUnlinkedValues(actor, record);
				const target = { formId: made, actorUuid: actor.uuid };
				const copies = [
					...actorTransformAbilities(copy.abilities, abilities, {
						...target,
						hero: actor.type === 'character',
					}),
					...actorTransformPartCopies(choices.moreAbilities ?? [], target),
				];
				if (copies.length)
					await actor.createEmbeddedDocuments('Item', copies, ACTOR_TRANSFORM_PART_CREATE);
				const featureEffects = chosenFeatureEffects(actor, choices.chosenFeatures ?? []);
				if (featureEffects.length) {
					await actor.createEmbeddedDocuments(
						'ActiveEffect',
						featureEffects,
						ACTOR_TRANSFORM_PART_CREATE,
					);
				}
			}
			await syncTokenSizes(actor);
		} catch (error) {
			await finishEnds(actor, made, { sendEvents: false });
			if (kept) await dropKeptTempHp(actor, kept, { linked: !!made });
			// The old Form ended and no new one started.
			if (oldActorTransform)
				sendActorTransformEvents(actor, ['onReturnToNormal'], oldActorTransform);
			console.error('Nimble | The Form did not start:', error);
			return 'notStarted';
		}
		const cardId = effectCardIdOf(choices.options);
		sendActorTransformEvents(actor, [current ? 'onChangeForm' : 'onTransform'], {
			host: cardId ? { cardId } : undefined,
			startedActorTransform: made ?? undefined,
		});
		return null;
	});
}
