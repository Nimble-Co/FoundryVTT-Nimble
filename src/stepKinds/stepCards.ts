import type { Component } from 'svelte';
import type { StepType } from '#types/stepKind.d.ts';
import ApplyEffectNode from '#view/chat/components/ApplyEffectNode.svelte';
import DamageNode from '#view/chat/components/DamageNode.svelte';
import DamageOutcomeNode from '#view/chat/components/DamageOutcomeNode.svelte';
import EndConditionsNode from '#view/chat/components/EndConditionsNode.svelte';
import HealingNode from '#view/chat/components/HealingNode.svelte';
import MoveNode from '#view/chat/components/MoveNode.svelte';
import PoolNode from '#view/chat/components/PoolNode.svelte';
import SavingThrowNode from '#view/chat/components/SavingThrowNode.svelte';
import TextNode from '#view/chat/components/TextNode.svelte';
import UseItemNode from '#view/chat/components/UseItemNode.svelte';
import WoundNode from '#view/chat/components/WoundNode.svelte';
import { isStepType } from './stepShapes.js';

// biome-ignore lint/suspicious/noExplicitAny: each kind's component takes its own node type
type AnyComponent = Component<any>;

/** The component that shows a step of each kind on the item card. A kind missing here is a type error. */
export const STEP_CARDS: { readonly [T in StepType]: AnyComponent } = {
	applyEffect: ApplyEffectNode,
	damage: DamageNode,
	damageOutcome: DamageOutcomeNode,
	endConditions: EndConditionsNode,
	healing: HealingNode,
	move: MoveNode,
	note: TextNode,
	pool: PoolNode,
	savingThrow: SavingThrowNode,
	useItem: UseItemNode,
	wound: WoundNode,
};

/** The card component of a step kind. Null for a type that no kind has. */
export function stepCardComponent(type: unknown): AnyComponent | null {
	return isStepType(type) ? STEP_CARDS[type] : null;
}
