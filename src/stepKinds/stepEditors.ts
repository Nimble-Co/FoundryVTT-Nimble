import type { Component } from 'svelte';
import type { StepType } from '#types/stepKind.d.ts';
import ApplyEffectEditor from './applyEffect/ApplyEffectEditor.svelte';
import DamageEditor from './damage/DamageEditor.svelte';
import DamageOutcomeEditor from './damageOutcome/DamageOutcomeEditor.svelte';
import EndConditionsEditor from './endConditions/EndConditionsEditor.svelte';
import HealingEditor from './healing/HealingEditor.svelte';
import MoveEditor from './move/MoveEditor.svelte';
import NoteEditor from './note/NoteEditor.svelte';
import PoolEditor from './pool/PoolEditor.svelte';
import SavingThrowEditor from './savingThrow/SavingThrowEditor.svelte';
import { isStepType } from './stepShapes.js';
import UseItemEditor from './useItem/UseItemEditor.svelte';
import WoundEditor from './wound/WoundEditor.svelte';

type AnyComponent = Component<any>;

/**
 * The editor of each step kind on the On use tab. Each takes `node`, `parentNode`, `document` and
 * `effects`. A kind missing here is a type error.
 */
export const STEP_EDITORS: { readonly [T in StepType]: AnyComponent } = {
	applyEffect: ApplyEffectEditor,
	damage: DamageEditor,
	damageOutcome: DamageOutcomeEditor,
	endConditions: EndConditionsEditor,
	healing: HealingEditor,
	move: MoveEditor,
	note: NoteEditor,
	pool: PoolEditor,
	savingThrow: SavingThrowEditor,
	useItem: UseItemEditor,
	wound: WoundEditor,
};

/** The editor of a step kind. Null for a type that no kind has. */
export function stepEditorComponent(type: unknown): AnyComponent | null {
	return isStepType(type) ? STEP_EDITORS[type] : null;
}
