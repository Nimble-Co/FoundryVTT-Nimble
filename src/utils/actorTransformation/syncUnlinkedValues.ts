import { SYSTEM_ID } from '#system';
import { ACTOR_HP_PATHS, ACTOR_WOUNDS_PATHS } from '../actor/actorHpChangePaths.js';
import { preparedMaxHpOption } from '../actor/preparedMaxHpOption.js';
import {
	BEFORE_ACTOR_TRANSFORM_FLAG,
	type BeforeActorTransform,
	beforeActorTransformOf,
} from './beforeActorTransform.js';
import { type ActorTransformHolder, currentActorTransform } from './currentActorTransform.js';

/** The values that a token can hold as its own, and their paths. Dice pools stay on the base actor. */
const PATHS = {
	hp: ACTOR_HP_PATHS.value,
	tempHp: ACTOR_HP_PATHS.temp,
	wounds: ACTOR_WOUNDS_PATHS.value,
} as const;

type TokenValue = keyof typeof PATHS;

interface StoredDelta {
	system?: object;
	flags?: object | null;
	effects?: { _id: string; system?: { form?: object | null } }[];
}

export interface ValueToken {
	actorLink?: boolean;
	/** Only an unlinked token has its own values. */
	delta?: { _source: StoredDelta } | null;
	actor:
		| (ActorTransformHolder & {
				toObject(): object;
				update(changes: object, options?: object): Promise<unknown>;
		  })
		| null;
}

export interface ActorWithValueTokens {
	getDependentTokens(options: { concreteOnly: true }): ValueToken[];
}

const pathOf = (value: TokenValue) => PATHS[value];

/** The values of `record` that the token holds itself. A token without one shows its base actor's. */
function ownValues(
	{ _source }: { _source: StoredDelta },
	record: BeforeActorTransform,
): TokenValue[] {
	return (Object.keys(PATHS) as TokenValue[]).filter(
		(value) =>
			record[value] !== undefined &&
			foundry.utils.getProperty(_source, pathOf(value)) !== undefined,
	);
}

/** The token has its own Form, or ended the Form of its base actor alone. */
const hasOwnActorTransform = ({ _source }: { _source: StoredDelta }, formId: string) =>
	(_source.effects ?? []).some((effect) => effect._id === formId || !!effect.system?.form);

/**
 * The unlinked tokens of a base actor whose Form starts or ends, with `record` as the base actor's
 * values from before it. A token with its own values stores them and gets the Form's HP at the
 * start. At the end each value of its own goes back: its stored one, or else the base actor's, which
 * it showed at the start. A token with its own Form, or that ended this Form alone, keeps its values.
 */
export async function syncUnlinkedValues(
	actor: ActorWithValueTokens,
	record: BeforeActorTransform,
): Promise<void> {
	for (const token of actor.getDependentTokens({ concreteOnly: true })) {
		const { delta, actor: tokenActor } = token;
		if (token.actorLink || !delta || !tokenActor || hasOwnActorTransform(delta, record.formId))
			continue;
		const own = ownValues(delta, record);
		const stored = beforeActorTransformOf(delta._source);
		const form = currentActorTransform(tokenActor);
		const updates: Record<string, unknown> = {};
		if (form?.effectId === record.formId) {
			if (stored || own.length < 1) continue;
			const shown = tokenActor.toObject();
			const values: Partial<BeforeActorTransform> = {};
			for (const value of Object.keys(PATHS) as TokenValue[]) {
				if (record[value] !== undefined) {
					values[value] = foundry.utils.getProperty(shown, pathOf(value)) as number;
				}
			}
			updates[`flags.${SYSTEM_ID}.${BEFORE_ACTOR_TRANSFORM_FLAG}`] = {
				...values,
				formId: record.formId,
			};
			if (form.maxHp !== null && own.includes('hp')) updates[PATHS.hp] = form.maxHp;
		} else {
			const values = stored?.formId === record.formId ? stored : record;
			for (const value of own) updates[pathOf(value)] = values[value];
			if (stored?.formId === record.formId) {
				updates[`flags.${SYSTEM_ID}.${BEFORE_ACTOR_TRANSFORM_FLAG}`] =
					new foundry.data.operators.ForcedDeletion();
			}
		}
		// A token's actor shows the record of its base actor, so a write with a diff drops the same values.
		if (Object.keys(updates).length) {
			await tokenActor.update(updates, { ...preparedMaxHpOption(), diff: false });
		}
	}
}
