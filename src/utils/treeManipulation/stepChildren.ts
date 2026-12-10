import { STEP_SHAPES, stepShapeOf } from '#stepKinds/stepShapes.js';
import type { EffectNode } from '#types/effectTree.js';
import type { StepChildSlots } from '#types/stepKind.d.ts';

const FAILED_SAVE_BY = /^failedSaveBy(\d+)$/;

/** The names of the lists beside `on` of every kind, such as `sharedRolls`. */
const LIST_NAMES = new Set(
	Object.values(STEP_SHAPES).flatMap((shape) => Object.keys(shape.children?.lists ?? {})),
);

type Holder = EffectNode & {
	on?: Record<string, unknown>;
	[list: string]: unknown;
};

/** The child slots of a step's kind. Null: the step holds no children. */
export function childSlotsOf(node: EffectNode): StepChildSlots | null {
	return stepShapeOf(node)?.children ?? null;
}

/**
 * Each child list of a step with the context that places it: the outcomes under `on` (a
 * `failedSaveBy` degree as `failedSaveBy<degree>`), then the lists beside `on`.
 */
export function childListsOf(node: EffectNode): [context: string, nodes: unknown[]][] {
	const slots = childSlotsOf(node);
	if (!slots) return [];
	const holder = node as Holder;
	const lists: [string, unknown[]][] = [];
	const on = holder.on ?? {};
	const byDegree = on.failedSaveBy as Record<string, unknown[]> | undefined;
	for (const [degree, nodes] of Object.entries(byDegree ?? {})) {
		lists.push([`failedSaveBy${degree}`, nodes ?? []]);
	}
	for (const [context, nodes] of Object.entries(on)) {
		if (context !== 'failedSaveBy' && Array.isArray(nodes)) lists.push([context, nodes]);
	}
	for (const list of Object.keys(slots.lists ?? {})) {
		if (Array.isArray(holder[list])) lists.push([list, holder[list] as unknown[]]);
	}
	return lists;
}

/** The step with its child lists taken off, as a flattened tree holds it. */
export function removeChildLists(node: EffectNode): void {
	const slots = childSlotsOf(node);
	if (!slots) return;
	const holder = node as Holder;
	delete holder.on;
	for (const list of Object.keys(slots.lists ?? {})) delete holder[list];
}

/** The step with an empty `on` and empty lists where it has none, as a rebuilt tree holds it. */
export function addEmptyChildLists(node: EffectNode): void {
	const slots = childSlotsOf(node);
	if (!slots) return;
	const holder = node as Holder;
	holder.on ??= {};
	for (const list of Object.keys(slots.lists ?? {})) holder[list] ??= [];
}

/**
 * Puts a child in the parent's list for the context. False when the parent has no children, the
 * context is empty, or the context names a list that the parent has not or that does not take the
 * child's kind.
 */
export function addChild(parent: EffectNode, context: string | null, child: EffectNode): boolean {
	const slots = childSlotsOf(parent);
	if (!slots || !context) return false;
	const holder = parent as Holder;

	const kinds = slots.lists?.[context];
	if (!kinds && LIST_NAMES.has(context)) return false;
	if (kinds) {
		if (!kinds.includes(child.type)) return false;
		holder[context] ??= [];
		(holder[context] as EffectNode[]).push(child);
		return true;
	}

	holder.on ??= {};
	const degree = FAILED_SAVE_BY.exec(context)?.[1];
	if (degree) {
		const byDegree = (holder.on.failedSaveBy ??= {}) as Record<string, EffectNode[]>;
		byDegree[degree] ??= [];
		byDegree[degree].push(child);
		return true;
	}
	holder.on[context] ??= [];
	(holder.on[context] as EffectNode[]).push(child);
	return true;
}
