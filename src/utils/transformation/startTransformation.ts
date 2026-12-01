import {
	DEFAULT_FORM_LOOK,
	type FormLook,
	NIMBLE_EFFECT_TYPE,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { keyedQueue } from '../keyedQueue.js';
import localize from '../localize.js';
import type { FormData, FormHolder } from './currentForm.js';
import { type CreatureCopy, formChanges } from './formChanges.js';
import { type ActorWithTokens, syncTokenSizes } from './syncTokenSizes.js';
import { type TokenSize, tokenSizeOf } from './tokenSize.js';
import { type TransformationRefusal, transformationRefusal } from './transformationRefusal.js';

export interface FormCreature {
	uuid: string;
	type: string;
	toObject(): {
		name: string;
		img?: string | null;
		system: { attributes: { sizeCategory: string } };
	};
	getTokenDocument(): Promise<{ toObject(): TokenSize & Record<string, unknown> }>;
}

export interface TransformingActor extends FormHolder, ActorWithTokens {
	uuid: string;
	type: string;
	createEmbeddedDocuments(type: 'ActiveEffect', data: object[]): Promise<unknown>;
}

interface FormChoices {
	creature: FormCreature;
	look?: Partial<FormLook>;
}

const starts = keyedQueue();

/** The stored data, because a creature that is itself transformed has the look of its Form. */
async function copyOf(creature: FormCreature): Promise<CreatureCopy> {
	const { name, img, system } = creature.toObject();
	const token = (await creature.getTokenDocument()).toObject();
	return { name, img: img ?? null, size: system.attributes.sizeCategory, token };
}

/** Turns `actor` into `creature`. Gives the reason when it cannot, and then changes nothing. */
export function startTransformation(
	actor: TransformingActor,
	{ creature, look: choices }: FormChoices,
): Promise<TransformationRefusal | null> {
	return starts.run(actor.uuid, async () => {
		const refusal = transformationRefusal(actor, creature);
		if (refusal) return refusal;

		const look = { ...DEFAULT_FORM_LOOK, ...choices };
		const copy = await copyOf(creature);
		const form: FormData = {
			creature: { uuid: creature.uuid, name: copy.name },
			look,
			tokenSize: tokenSizeOf(copy.token),
		};
		await actor.createEmbeddedDocuments('ActiveEffect', [
			{
				type: NIMBLE_EFFECT_TYPE,
				name: localize('NIMBLE.transformation.form', { form: copy.name }),
				img: copy.img,
				system: { changes: formChanges(copy, look), form },
			},
		]);
		await syncTokenSizes(actor);
		return null;
	});
}
