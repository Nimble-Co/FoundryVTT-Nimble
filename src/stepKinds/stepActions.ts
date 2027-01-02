import type { EffectNode } from '#types/effectTree.js';
import type { StepActions, StepOf, StepType } from '#types/stepKind.d.ts';
import { applyEffectActions } from './applyEffect/applyEffectActions.js';
import { damageActions } from './damage/damageActions.js';
import { damageOutcomeActions } from './damageOutcome/damageOutcomeActions.js';
import { endConditionsActions } from './endConditions/endConditionsActions.js';
import { healingActions } from './healing/healingActions.js';
import { moveActions } from './move/moveActions.js';
import { noteActions } from './note/noteActions.js';
import { poolActions } from './pool/poolActions.js';
import { savingThrowActions } from './savingThrow/savingThrowActions.js';
import { stepShapeOf } from './stepShapes.js';
import { summonCreatureActions } from './summonCreature/summonCreatureActions.js';
import { useItemActions } from './useItem/useItemActions.js';
import { woundActions } from './wound/woundActions.js';

/** The actions of each step kind. A kind missing here is a type error. */
export const STEP_ACTIONS: { readonly [T in StepType]: StepActions<StepOf<T>> } = {
	applyEffect: applyEffectActions,
	damage: damageActions,
	damageOutcome: damageOutcomeActions,
	endConditions: endConditionsActions,
	healing: healingActions,
	move: moveActions,
	note: noteActions,
	pool: poolActions,
	savingThrow: savingThrowActions,
	summonCreature: summonCreatureActions,
	useItem: useItemActions,
	wound: woundActions,
};

/** The actions of a step's kind. Null for a type that no kind has. */
export function stepActionsOf<N extends EffectNode>(node: N): StepActions<N> | null {
	return stepShapeOf(node) ? (STEP_ACTIONS[node.type] as unknown as StepActions<N>) : null;
}
