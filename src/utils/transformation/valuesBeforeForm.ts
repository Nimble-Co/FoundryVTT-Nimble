import type { FormKeepAtEnd } from '../../models/activeEffect/nimbleEffectChoices.js';
import { DicePoolRuleConfig } from '../dicePool/dicePoolRuleConfig.js';
import type { BeforeForm, PoolFaces } from './beforeForm.js';

type Flagged = { flags?: object | null };

export interface ValuedActor {
	toObject(): {
		system: {
			attributes: {
				hp?: { value?: number; max?: number; temp?: number };
				wounds?: { value?: number };
				[key: string]: unknown;
			};
		};
		flags?: object | null;
	};
	items: Iterable<Flagged & { id: string | null }>;
}

type StoredPools = Record<string, { faces?: number[] } | null | undefined>;

const poolsOf = ({ flags }: Flagged) =>
	((flags as Record<string, Record<string, unknown> | undefined> | null | undefined)?.[
		DicePoolRuleConfig.flagScope
	]?.[DicePoolRuleConfig.flagKey] ?? {}) as StoredPools;

const facesOf = (pools: StoredPools, item: string | null): PoolFaces[] =>
	Object.entries(pools).flatMap(([id, pool]) =>
		Array.isArray(pool?.faces) ? [{ item, id, faces: [...pool.faces] }] : [],
	);

/**
 * The stored values that go back at the end of a Form: the HP when the Form has its own or when it
 * does not keep them, and each value that does not keep its current value.
 */
export function valuesBeforeForm(
	actor: ValuedActor,
	{ keepAtEnd, hpKept }: { keepAtEnd: FormKeepAtEnd; hpKept: boolean },
): Omit<BeforeForm, 'formId'> {
	const stored = actor.toObject();
	const { hp, wounds } = stored.system.attributes;
	const values: Omit<BeforeForm, 'formId'> = {};
	if ((!hpKept || !keepAtEnd.hp) && hp?.value !== undefined) values.hp = hp.value;
	if (!keepAtEnd.tempHp && hp?.temp !== undefined) values.tempHp = hp.temp;
	if (!keepAtEnd.wounds && wounds?.value !== undefined) values.wounds = wounds.value;
	if (!keepAtEnd.pools) {
		values.pools = [
			...facesOf(poolsOf(stored), null).filter(({ id }) => id.startsWith('actor:')),
			...[...actor.items].flatMap((item) => (item.id ? facesOf(poolsOf(item), item.id) : [])),
		];
	}
	return values;
}
