import type { StepComponent, StepType } from '#types/stepKind.d.ts';
import ApplyEffectEditor from './applyEffect/ApplyEffectEditor.svelte';
import DamageEditor from './damage/DamageEditor.svelte';
import DamageOutcomeEditor from './damageOutcome/DamageOutcomeEditor.svelte';
import EndConditionsEditor from './endConditions/EndConditionsEditor.svelte';
import HealingEditor from './healing/HealingEditor.svelte';
import MoveEditor from './move/MoveEditor.svelte';
import NoteEditor from './note/NoteEditor.svelte';
import PoolEditor from './pool/PoolEditor.svelte';
import SavingThrowEditor from './savingThrow/SavingThrowEditor.svelte';
import { stepKindLookup } from './stepShapes.js';
import SummonCreatureEditor from './summonCreature/SummonCreatureEditor.svelte';
import UseItemEditor from './useItem/UseItemEditor.svelte';
import WoundEditor from './wound/WoundEditor.svelte';

/**
 * The editor of each step kind on the On use tab. Each takes `node`, `parentNode`, `document` and
 * `effects`. A kind missing here is a type error.
 */
export const STEP_EDITORS: { readonly [T in StepType]: StepComponent } = {
	applyEffect: ApplyEffectEditor,
	damage: DamageEditor,
	damageOutcome: DamageOutcomeEditor,
	endConditions: EndConditionsEditor,
	healing: HealingEditor,
	move: MoveEditor,
	note: NoteEditor,
	pool: PoolEditor,
	savingThrow: SavingThrowEditor,
	summonCreature: SummonCreatureEditor,
	useItem: UseItemEditor,
	wound: WoundEditor,
};

/** The editor of a step kind. Null for a type that no kind has. */
export const stepEditorComponent = stepKindLookup(STEP_EDITORS);
