import type { NimbleBaseItem } from '../../src/documents/item/base.svelte.ts';
import type { EffectNode } from '../effectTree.d.ts';

/** The props of a step kind's editor on the On use tab. */
export interface StepEditorProps<N extends EffectNode = EffectNode> {
	node: N;
	/** The step that holds this one; null at the root. */
	parentNode?: EffectNode | null;
	document: NimbleBaseItem;
	/** The whole effect tree of the item. */
	effects: EffectNode[];
}

/** The props of the hidden add menu that follows a header of the On use tab. */
export interface StepAddButtonsProps {
	/** The step that gets the new child; null adds a step at the root. */
	node?: EffectNode | null;
	/** The child list of `node` that gets the new step. */
	context?: string | null;
	document: NimbleBaseItem;
	effects: EffectNode[];
}
