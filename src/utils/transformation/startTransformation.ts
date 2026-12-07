import { SYSTEM_ID } from '#system';
import {
	DEFAULT_FORM_ABILITIES,
	DEFAULT_FORM_HP,
	DEFAULT_FORM_LOOK,
	type FormAbilities,
	type FormHpChoices,
	type FormKeep,
	type FormKeepAtEnd,
	type FormLook,
	type FormNumberChoices,
	KEEP_ALL,
	KEEP_ALL_AT_END,
	LOOK_ONLY_NUMBERS,
	NIMBLE_EFFECT_TYPE,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { ACTOR_HP_PATHS } from '../actor/actorHpChangePaths.js';
import { monsterArmorOf } from '../actor/monsterArmorOf.js';
import { preparedMaxHpOption } from '../actor/preparedMaxHpOption.js';
import localize from '../localize.js';
import { BEFORE_FORM_FLAG } from './beforeForm.js';
import { type CreatureSystem, creatureStats } from './creatureStats.js';
import type { FormData } from './currentForm.js';
import { finishEnds, type TransformedActor } from './finishEnds.js';
import { type AbilitySource, formAbilities } from './formAbilities.js';
import { type CreatureCopy, formChanges } from './formChanges.js';
import { formMaxHp, type RollDataHolder } from './formMaxHp.js';
import type { FormPart } from './formPart.js';
import { FORM_PART_CREATE } from './formPartCreate.js';
import { syncTokenSizes } from './syncTokenSizes.js';
import { syncUnlinkedValues } from './syncUnlinkedValues.js';
import { type TokenSize, tokenSizeOf } from './tokenSize.js';
import { transformations } from './transformationQueue.js';
import { type TransformationRefusal, transformationRefusal } from './transformationRefusal.js';
import { valuesBeforeForm } from './valuesBeforeForm.js';

export interface FormCreature {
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
	): Promise<FormPart[] | undefined>;
}

interface FormChoices {
	creature: FormCreature;
	look?: Partial<FormLook>;
	/** Without them, a Form keeps the numbers of Look only. */
	numbers?: Partial<FormNumberChoices>;
	/** The HP of a Form that does not keep the actor's HP. */
	hp?: Partial<FormHpChoices>;
	/** Without them, each value keeps its current value at the end. */
	keepAtEnd?: Partial<FormKeepAtEnd>;
	/** Without them, every group is kept. */
	keep?: { groups?: Partial<FormKeep['groups']>; items?: FormKeep['items'] };
	/** Without them, the Form gives the creature's Features and Actions. */
	abilities?: Partial<FormAbilities>;
}

/** The stored data, because a creature that is itself transformed has the look of its Form. */
async function copyOf(
	creature: FormCreature,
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

/** Turns `actor` into `creature`. Gives the reason when it cannot, and then changes nothing. */
export function startTransformation(
	actor: TransformingActor,
	{ creature, look: lookChoices, numbers: numberChoices, ...choices }: FormChoices,
): Promise<TransformationRefusal | null> {
	return transformations.run(actor.uuid, async () => {
		const refusal = transformationRefusal(actor, creature);
		if (refusal) return refusal;

		const look = { ...DEFAULT_FORM_LOOK, ...lookChoices };
		const numbers = { ...LOOK_ONLY_NUMBERS, ...numberChoices };
		const hp = { ...DEFAULT_FORM_HP, ...choices.hp };
		const keepAtEnd = { ...KEEP_ALL_AT_END, ...choices.keepAtEnd };
		const abilities = { ...DEFAULT_FORM_ABILITIES, ...choices.abilities };
		const copy = await copyOf(creature);
		const hasMonsterArmor = !!monsterArmorOf(actor.toObject().system.attributes.armor);
		await finishEnds(actor);
		const maxHp = numbers.hp === 'keep' ? null : formMaxHp(actor, copy.stats.hp, hp);
		if (maxHp === null) numbers.hp = 'keep';
		const before = valuesBeforeForm(actor, { keepAtEnd, hpKept: maxHp === null });
		const form: FormData = {
			creature: { uuid: creature.uuid, name: copy.name },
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
			},
			abilities,
		};
		let made: string | null = null;
		try {
			const [effect] =
				(await actor.createEmbeddedDocuments('ActiveEffect', [
					{
						type: NIMBLE_EFFECT_TYPE,
						name: localize('NIMBLE.transformation.form', { form: copy.name }),
						img: copy.img,
						system: { changes: formChanges(copy, look, numbers, { hasMonsterArmor }), form },
					},
				])) ?? [];
			made = effect?.id ?? null;
			if (made) {
				const record = { ...before, formId: made };
				const updates: Record<string, unknown> = {
					[`flags.${SYSTEM_ID}.${BEFORE_FORM_FLAG}`]: record,
				};
				if (maxHp !== null) updates[ACTOR_HP_PATHS.value] = maxHp;
				// No diff: the actor of a token shows the record of its base actor.
				await actor.update(updates, { ...preparedMaxHpOption(), diff: false });
				if (!actor.isToken) await syncUnlinkedValues(actor, record);
				const copies = formAbilities(copy.abilities, abilities, {
					formId: made,
					actorUuid: actor.uuid,
					hero: actor.type === 'character',
				});
				if (copies.length) await actor.createEmbeddedDocuments('Item', copies, FORM_PART_CREATE);
			}
			await syncTokenSizes(actor);
		} catch (error) {
			await finishEnds(actor, made);
			throw error;
		}
		return null;
	});
}
