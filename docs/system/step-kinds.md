---
title: "Step Kinds"
outline: deep
---

# Step Kinds

An item's On use tab holds a tree of steps: Damage, Saving Throw, Apply Effect and the rest. The tree is stored in `system.activation.effects` as `EffectNode` objects (`types/effectTree.d.ts`). The `type` of a step names its **step kind**.

All code for one kind lives in `src/stepKinds/<type>/`, in four parts. Each part has a registry that lists every kind. A registry is typed over `EffectNode['type']`, so a kind missing from one is a type error.

| Part | File | Registry | What it holds |
|---|---|---|---|
| Shape | `<type>Shape.ts` | `STEP_SHAPES` (`stepShapes.ts`) | The defaults of a new step, its name in the add menu, where the menu offers it (`addTo`), its child slots, its card group, and whether it is a click step, goes to the user, or needs the card |
| Actions | `<type>Actions.ts` | `STEP_ACTIONS` (`stepActions.ts`) | What it does with cards and documents: whether the card records it as used, the click of its button, applying it to the user on use, the word of its Inline Use chip, and what adding it does to the item. Each part is optional |
| Editor | `<Type>Editor.svelte` | `STEP_EDITORS` (`stepEditors.ts`) | Its editor on the On use tab |
| Card | in `src/view/chat/components/` | `STEP_CARDS` (`stepCards.ts`) | How the item card shows it |

The parts are split by what they import. The tree helpers in `src/utils/treeManipulation/` read the shapes, and the card code imports the tree helpers, so a shape must not import card code. The actions and views can.

## Add a step kind

1. Add the node type to the `EffectNode` union in `types/effectTree.d.ts`.
2. Make `src/stepKinds/<type>/` with a shape, an actions object (`{}` if it has none) and an editor.
3. Add a card component, or reuse one.
4. Add one line to each of the four registries.
5. Add the words to `public/lang/en.json`.

The add menu, the card groups, Inline Use, free uses, self steps on use and the tree helpers then work with the new kind. A kind that needs a new card section also needs a case in `groupNodes` (`src/view/dataPreparationHelpers/effectTree/groupNodes.ts`).

## Child steps

Only Damage and Saving Throw hold children. A shape declares them in `children`:

- `outcomes: true`: lists under `on` by outcome (`hit`, `miss`, `criticalHit`, `failedSave`, `passedSave`), and `on.failedSaveBy` by degree.
- `lists`: lists beside `on`, with the kinds each takes. A save's `sharedRolls` takes only Damage.

`src/utils/treeManipulation/stepChildren.ts` reads these slots for `flattenEffectsTree`, `reconstructEffectsTree`, `findNodeById` and `createEffectNode`. A flattened step names its slot in `parentContext`; a `failedSaveBy` degree is `failedSaveBy<degree>`.

## Editors

An editor takes `node`, `parentNode`, `document` and `effects`. The damage and save editors render their children with `stepEditorComponent` from the Svelte context, because the registry imports them. `StepAddButtons` is the hidden add menu that follows a header, and `showStepAddButtons` is the click that shows it.

The tree styles live in `ItemActivationEffectsConfigTab.svelte` and are global under `.nimble-effect-tree`. Mark an editor's own tree lists, items, hint spans and buttons with the `nimble-effect-tree__list`, `__item`, `__hint` and `__button` classes. Elements without these classes, such as the lists inside `TagGroup`, do not get the tree styles.

::: details What stays outside the kinds
- The roll stage in `ItemActivationManager`, which keeps the activate order.
- Upcast (`applyUpcastDeltas.ts`): each operation names the steps it changes.
- Condition references in the condition settings, for Apply Effect and End Conditions.
- Code that looks for one kind, such as the first damage step.
- Self healing on use (`applySelfHealing` on the chat message), which runs in its own place.
:::
