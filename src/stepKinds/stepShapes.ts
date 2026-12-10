import type { EffectNode } from '#types/effectTree.js';
import type { StepOf, StepShape, StepType } from '#types/stepKind.d.ts';
import { applyEffectShape } from './applyEffect/applyEffectShape.js';
import { damageShape } from './damage/damageShape.js';
import { damageOutcomeShape } from './damageOutcome/damageOutcomeShape.js';
import { endConditionsShape } from './endConditions/endConditionsShape.js';
import { healingShape } from './healing/healingShape.js';
import { moveShape } from './move/moveShape.js';
import { noteShape } from './note/noteShape.js';
import { poolShape } from './pool/poolShape.js';
import { savingThrowShape } from './savingThrow/savingThrowShape.js';
import { summonCreatureShape } from './summonCreature/summonCreatureShape.js';
import { useItemShape } from './useItem/useItemShape.js';
import { woundShape } from './wound/woundShape.js';

/** The shape of each step kind. A kind missing here is a type error. */
export const STEP_SHAPES: { readonly [T in StepType]: StepShape<StepOf<T>> } = {
	applyEffect: applyEffectShape,
	damage: damageShape,
	damageOutcome: damageOutcomeShape,
	endConditions: endConditionsShape,
	healing: healingShape,
	move: moveShape,
	note: noteShape,
	pool: poolShape,
	savingThrow: savingThrowShape,
	summonCreature: summonCreatureShape,
	useItem: useItemShape,
	wound: woundShape,
};

export function isStepType(type: unknown): type is StepType {
	return typeof type === 'string' && Object.hasOwn(STEP_SHAPES, type);
}

/** A lookup in a table with a value for each step kind. It gives null for a type that no kind has. */
export function stepKindLookup<V>(
	table: { readonly [T in StepType]: V },
): (type: unknown) => V | null {
	return (type) => (isStepType(type) ? table[type] : null);
}

/** The shape of a step's kind. Null for a type that no kind has, such as old stored data. */
export function stepShapeOf<N extends EffectNode>(node: N): StepShape<N> | null {
	return isStepType(node?.type) ? (STEP_SHAPES[node.type] as unknown as StepShape<N>) : null;
}
