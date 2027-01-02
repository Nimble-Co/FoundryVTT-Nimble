---
title: Code Style Guide
---

# Code Style Guide

This guide documents the coding conventions and patterns for the Nimble FoundryVTT system. It adapts Svelte best practices for the unique requirements of the Nimble FoundryVTT system module.

## Table of Contents

- [Foundational Principles](#foundational-principles)
- [Directory Structure](#directory-structure)
- [File Naming Conventions](#file-naming-conventions)
- [Svelte Components](#svelte-components)
- [TypeScript Patterns](#typescript-patterns)
- [State Management](#state-management)
- [Imports and Exports](#imports-and-exports)
- [Styling](#styling)
- [Testing](#testing)
- [FoundryVTT Integration](#foundryvtt-integration)
- [Shared Code Inventory](#shared-code-inventory)

---

## Foundational Principles

### 1. Write Self-Documenting Code

Code should be self-explanatory through clear organization and naming. Well-named code reduces the need for comments and makes the codebase easier to navigate.

#### Naming Conventions

| Element | Convention | Examples |
|---------|------------|----------|
| **Variables** | Descriptive names that convey purpose | `isCharacterDead`, `totalDamageDealt`, `formattedModifier` |
| **Functions** | Verbs that describe the action | `calculateModifier`, `applyDamage`, `formatRollResult` |
| **Components** | Nouns that describe what they represent | `PlayerCharacterSheet`, `AbilityScores`, `SpellSlotTracker` |
| **Constants** | SCREAMING_SNAKE_CASE for true constants | `MAX_ABILITY_SCORE`, `DEFAULT_HIT_DIE`, `SKILL_PROFICIENCY_MULTIPLIER` |

**Avoid abbreviated or unclear names:**

```typescript
// Bad
const d = new Date();
const fn = (a) => a.s + a.m;
const x = items.filter((i) => i.a && !i.d);

// Good
const currentDate = new Date();
const calculateTotalBonus = (ability) => ability.score + ability.modifier;
const activeItems = items.filter((item) => item.isActive && !item.isDeleted);
```

#### Code Organization Principles

Code should be:

- **Well-organized**, Group related logic together, separate concerns appropriately
- **Easy to reason about**, A developer should understand the flow without extensive documentation
- **Easy to understand**, Prefer clarity over cleverness; straightforward code is better than clever one-liners
- **Clear for humans to follow**, Structure code so the intent is obvious at a glance

---

### 2. Don't Repeat Yourself

Look for existing utilities, stores, and components before building new ones. If you find yourself copying logic from one component into another, extract it into a shared abstraction.

See the [Shared Code Inventory](#shared-code-inventory) section for utilities, stores, and components that already exist.

#### When to Extract

Use these trigger rules to decide when to extract code:

| Situation | Action |
|-----------|--------|
| Type used by 2+ files | Keep it beside the code it belongs to (AGENTS.md: related types may share a file). Extract to a `types/` file when no one module owns it |
| Same literal repeated in 2+ files | Extract to `config.ts` or a constants file |
| Pure helper used by 2+ files | Extract to `src/utils/` |
| Component used by 2+ features | Extract to `src/view/components/` |

#### Promotion Rules (Local → Shared)

Use this rule to decide where code should live:

**A) Default: Keep code local**

If a helper, utility, or component is only used in one place, keep it there. Don't pre-emptively extract.

```
src/view/sheets/components/AbilityScores.svelte  ← helper function used only here stays here
```

**B) Promote when it becomes shared**

When code is reused, promote it to the narrowest common ancestor:

1. **Shared within a feature**, Move to feature's root directory
   ```
   src/view/sheets/helpers/calculateModifier.ts  ← used by multiple sheet components
   ```

2. **Shared across features**, Move to global shared location
   ```
   src/utils/calculateModifier.ts  ← used by sheets AND dialogs AND chat
   ```

**C) Import smell heuristic**

If a file imports from a distant, unrelated directory for a helper that seems feature-specific, consider:
- Moving that helper down into the feature that uses it most
- Or promoting it to a true shared utility if multiple features need it

**Avoid over-extraction:**
- Keep small private helpers in the same file unless there's a clear "domain module" boundary
- Don't create micro-files for single helpers, prefer one cohesive module per domain

---

### 3. Avoid Premature Optimization

Write clear, correct code first. Optimize only when you have evidence of a performance problem.

> "Premature optimization is the root of all evil", Donald Knuth

#### Principles

- **Correctness first**, Code that works correctly but slowly is better than fast code that's wrong or unmaintainable
- **Measure before optimizing**, Use browser profilers or logging to identify actual bottlenecks
- **Optimize the right thing**, The perceived slow spot is often not the actual bottleneck
- **Readability matters**, Optimized code is often harder to understand and maintain

#### When NOT to Optimize

```svelte
<script lang="ts">
  // Unnecessary, simple derivation, no expensive computation
  const fullName = $derived(`${firstName} ${lastName}`);

  // Just use the simple version
  const fullName = `${firstName} ${lastName}`;
</script>
```

#### When TO Optimize

Optimize when you have:

- **Measured evidence** of a performance problem (profiler data, slow interactions)
- **Expensive computations** that run on every render (complex filtering, sorting large arrays)
- **Components re-rendering excessively** due to unnecessary reactivity

```svelte
<script lang="ts">
  // Large dataset transformation, worth memoizing with $derived
  const sortedAndFilteredItems = $derived(
    items
      .filter((item) => item.status === activeFilter)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  );
</script>
```

**Rule of thumb:** If you can't articulate what performance problem you're solving, you probably don't need the optimization.

---

## Directory Structure

### Overview

Our structure adapts Svelte conventions for FoundryVTT's module architecture. Unlike SvelteKit applications that use file-based routing, we organize by **feature and document type**.

```
src/
├── nimble.ts              # Main entry point
├── config.ts              # System configuration constants
├── game.ts                # Game instance setup
│
├── actions/               # User-triggered action handlers
├── canvas/                # Canvas rendering and layers
├── dice/                  # Custom dice implementations
│   └── terms/             # Dice term classes
├── documents/             # FoundryVTT document classes
│   ├── actor/             # Actor implementations
│   ├── item/              # Item implementations
│   ├── dialogs/           # Document-specific dialogs
│   └── sheets/            # Sheet class definitions
├── enrichers/             # Text enricher implementations
├── hooks/                 # FoundryVTT lifecycle hooks
├── managers/              # Game logic managers
├── migration/             # Data migration scripts
├── models/                # Data model definitions
│   ├── actor/             # Actor data models
│   ├── item/              # Item data models
│   ├── fields/            # Custom field types
│   ├── chat/              # Chat message models
│   └── combatant/         # Combat models
├── pixi/                  # PIXI.js integrations
├── settings/              # Game settings registration
├── stores/                # Svelte stores
├── utils/                 # Utility functions
│   └── [feature]/         # Feature-specific utilities
│
├── view/                  # Svelte UI components
│   ├── components/        # Shared, reusable components
│   ├── sheets/            # Character/item sheet components
│   │   ├── components/    # Sheet-specific sub-components
│   │   └── pages/         # Tab page components
│   ├── dialogs/           # Dialog components
│   │   └── components/    # Dialog-specific sub-components
│   ├── chat/              # Chat message components
│   │   └── components/    # Chat-specific sub-components
│   ├── ui/                # UI overlay components
│   │   └── components/    # UI-specific sub-components
│   ├── handlers/          # Event handlers for views
│   └── dataPreparationHelpers/  # View data transformation
│
└── scss/                  # Stylesheets
    ├── base/              # Reset, variables, mixins
    ├── components/        # Component-specific styles
    ├── utils/             # SCSS utilities
    └── vendor/            # Third-party style overrides
```

### Key Principles

1. **Co-location**: Keep related code close together. Sheet components and their sub-components live in the same directory tree.

2. **Feature-based organization**: Group by what the code does (sheets, dialogs, chat) rather than by file type.

3. **Shared code in `components/`**: Only truly reusable components belong in top-level `components/` directories. Feature-specific components stay with their feature.

4. **Flat within features**: Avoid deeply nested directories. Two levels is usually sufficient (e.g., `view/sheets/components/`).

### Where to Put New Code

| Code Type | Location |
|-----------|----------|
| New Svelte component used by one sheet | `src/view/sheets/components/` |
| New Svelte component used across multiple features | `src/view/components/` |
| New dialog | `src/view/dialogs/` |
| Dialog sub-component | `src/view/dialogs/components/` |
| New actor/item type | `src/documents/actor/` or `src/documents/item/` |
| New data model | `src/models/actor/` or `src/models/item/` |
| Utility function | `src/utils/` or `src/utils/[feature]/` |
| Svelte store | `src/stores/` |
| FoundryVTT hook | `src/hooks/` |
| System configuration | `src/config.ts` |
| Component prop types | `types/components/` |
| Shared type definitions | `types/` |

---

## File Naming Conventions

### Summary Table

| Type | Convention | Example |
|------|------------|---------|
| Svelte components | PascalCase | `PlayerCharacterSheet.svelte` |
| TypeScript classes | PascalCase | `NimbleCharacter.ts` |
| TypeScript functions/utilities | camelCase | `localize.ts` |
| Data models | PascalCase with suffix | `CharacterDataModel.ts` |
| Directories | camelCase | `dataPreparationHelpers/` |
| Test files | `.test.ts` suffix | `isCombatantDead.test.ts` |
| SCSS files | kebab-case with `_` prefix for partials | `_variables.scss` |

### Svelte Component Naming

Use descriptive PascalCase names that indicate the component's purpose:

```
# Good
PlayerCharacterSheet.svelte    # Sheet for player characters
AbilityScores.svelte           # Displays ability scores
HitPointBar.svelte             # Visual HP representation
CharacterLevelUpDialog.svelte  # Dialog for leveling up

# Avoid
Sheet.svelte                   # Too generic
PC.svelte                      # Unclear abbreviation
ability.svelte                 # Should be PascalCase
```

### Naming Suffixes

Use consistent suffixes to indicate component type:

| Suffix | Usage | Example |
|--------|-------|---------|
| `Sheet` | Top-level sheet components | `PlayerCharacterSheet.svelte` |
| `Dialog` | Dialog components | `ActorCreationDialog.svelte` |
| `Tab` | Tab page components | `PlayerCharacterBioTab.svelte` |
| `Card` | Card-style display components | `SpellCard.svelte` |
| `List` | List display components | `InventoryList.svelte` |
| `Form` | Form components | `AttributeForm.svelte` |
| `Button` | Button components | `RollButton.svelte` |
| `Modal` | Modal overlays | `ConfirmationModal.svelte` |

---

## Svelte Components

### Component Structure

Order sections consistently within `.svelte` files:

```svelte
<script lang="ts">
  // 1. Type imports
  import type { NimbleCharacterData } from '#types/actor';
  import type { HitPointBarProps } from '../../types/components/HitPointBar.d.ts';

  // 2. Component imports
  import AbilityScores from './AbilityScores.svelte';

  // 3. Utility imports
  import localize from '../../utils/localize.ts';

  // 4. Store imports
  import { keyPressStore } from '#stores/keyPressStore.ts';

  // 5. Context
  const actor = getContext('actor');

  // 6. Props
  let { currentHP, maxHP, onUpdate }: HitPointBarProps = $props();

  // 7. State creation via factory (see "Co-located State Files")
  const state = createHitPointBarState(() => ({ currentHP, maxHP, onUpdate }));

  // 8. Destructuring of state:
  //    - Functions: const { handleClick } = state;
  //    - Reactive getters: const hpPercentage = $derived(state.hpPercentage);
  const { handleClick } = state;
  const hpPercentage = $derived(state.hpPercentage);
</script>

<!-- Template -->
<div class="component-name">
  <!-- ... -->
</div>

<style lang="scss">
  /* Scoped styles */
</style>
```

### Props Definition

Define prop types in separate type files, then import them in components:

```typescript
// types/components/HitPointBar.d.ts
export interface HitPointBarProps {
  currentHP: number;
  maxHP: number;
  onUpdate?: (value: number) => void;
}
```

```svelte
<script lang="ts">
  import type { HitPointBarProps } from '../../types/components/HitPointBar.d.ts';

  let { currentHP, maxHP, onUpdate }: HitPointBarProps = $props();
</script>
```

For complex optional patterns, define union types in the type file:

```typescript
// types/components/ValueEditor.d.ts
interface BaseProps {
  value: number;
  onChange?: (value: number) => void;
}

interface Editable extends BaseProps {
  onChange: NonNullable<BaseProps['onChange']>;
}

interface ReadOnly extends BaseProps {
  readonly: true;
}

export type ValueEditorProps = Editable | ReadOnly;
```

```svelte
<script lang="ts">
  import type { ValueEditorProps } from '../../types/components/ValueEditor.d.ts';

  let props: ValueEditorProps = $props();
</script>
```

### Co-located State Files

For components with significant reactive state or event-handling logic, extract that logic into a co-located `.svelte.ts` file. This keeps the `.svelte` component as a thin template layer and makes state logic independently testable.

When the logic in a `.svelte` component's `<script>` block exceeds 30 lines, extract it into a co-located `.svelte.ts` file. This includes:

- Reactive state (`$state`, `$derived`, `$effect`)
- Event handlers and callbacks
- Data extraction and transformation functions

Only use the `.svelte.ts` extension when the file actually contains runes (`$state`, `$derived`, `$effect`). Plain TypeScript helpers use `.ts`.

**State file structure:**

Export a `create{ComponentName}State()` factory function that takes getter functions for reactive props and returns an object with `get` accessors for reactive values and direct references for functions:

```typescript
// HitPointBar.svelte.ts
import type { HitPointBarProps } from '../../types/components/HitPointBar.d.ts';

export function createHitPointBarState(getProps: () => HitPointBarProps) {
  const hpPercentage = $derived((getProps().currentHP / getProps().maxHP) * 100);
  let isEditing = $state(false);

  function handleClick() {
    isEditing = !isEditing;
  }

  return {
    get hpPercentage() { return hpPercentage; },
    get isEditing() { return isEditing; },
    handleClick,
  };
}
```

Key rules for the factory:

| Rule | Reason |
|------|--------|
| Props passed as getter functions (`() => props.value`) | Allows the factory to track reactivity — raw values would be stale snapshots |
| Reactive values returned as `get` accessors | Caller observes live reactive values, not frozen copies |
| Functions returned directly | Functions are stable references and don't need `get` accessors |

**Wiring the factory in the component:**

```svelte
<script lang="ts">
  // 1. Type imports
  import type { HitPointBarProps } from '../../types/components/HitPointBar.d.ts';

  // 2. State file import
  import { createHitPointBarState } from './HitPointBar.svelte.ts';

  // 3. Props
  let { currentHP, maxHP, onUpdate }: HitPointBarProps = $props();

  // 4. State creation via factory
  const state = createHitPointBarState(() => ({ currentHP, maxHP, onUpdate }));

  // 5. Destructure — functions directly, reactive values via $derived
  const { handleClick } = state;
  const hpPercentage = $derived(state.hpPercentage);
</script>
```

---

### Context Usage

Use Svelte context for data that needs to flow through many component layers:

```svelte
<script lang="ts">
  import { getContext, setContext } from 'svelte';

  // Getting context (in child components)
  const actor = getContext<NimbleCharacter>('actor');
  const editingEnabled = getContext<boolean>('editingEnabled');

  // Setting context (in parent components)
  setContext('actor', actor);
  setContext('editingEnabled', true);
</script>
```

**When to use context vs props:**

| Use Context | Use Props |
|-------------|-----------|
| Data needed by many nested children | Direct parent-child communication |
| Global state (actor, sheet mode) | Component-specific configuration |
| Avoiding prop drilling | Values that change frequently |

### Event Handling

Use callback props for child-to-parent communication:

```svelte
<!-- Parent -->
<ChildComponent onSave={handleSave} onCancel={handleCancel} />

<!-- Child -->
<script lang="ts">
  interface Props {
    onSave: (data: FormData) => void;
    onCancel: () => void;
  }

  let { onSave, onCancel }: Props = $props();
</script>

<button onclick={() => onSave(formData)}>Save</button>
```

### Component Size Guidelines

- **Small components (< 100 lines)**: Keep in single file
- **Medium components (100-500 lines)**: Consider extracting sub-components
- **Large components (> 500 lines)**: Definitely split into sub-components

Signs a component should be split:
- Multiple unrelated concerns
- Repeated markup patterns
- Deeply nested template logic
- Multiple `$effect` blocks for different purposes

### Component Design Principles

#### Components Should Be Easy to Plug In

Components should require the minimum number of props necessary. If the consumer has to pass more than a few props, consider whether some can be defaults, derived internally, or split into composition.

**Good example, minimal required props:**

```svelte
<!-- Just the essential data, component handles the rest -->
<ConfirmationDialog
  opened={isOpen}
  onClose={close}
  title="Delete Item"
  onConfirm={handleDelete}
/>
```

**Good example, composable via slots:**

```svelte
<Sheet {actor}>
  <svelte:fragment slot="header">
    <SheetHeader {actor} />
  </svelte:fragment>
  <svelte:fragment slot="content">
    <AbilityScores {actor} />
    <Skills {actor} />
  </svelte:fragment>
</Sheet>
```

**Avoid, too many props when a single object would suffice:**

```svelte
<!-- Bad: spreading every field as a separate prop -->
<CharacterBadge
  id={character.id}
  name={character.name}
  level={character.level}
  class={character.class}
  hitPoints={character.hitPoints}
  maxHitPoints={character.maxHitPoints}
  armorClass={character.armorClass}
  onClick={handleClick}
/>

<!-- Good: pass the typed object -->
<CharacterBadge character={character} onClick={handleClick} />
```

#### Handle Loading and Empty States

Every component that depends on async data should account for three states:

| State | Treatment |
|-------|-----------|
| **Loading** | Show skeleton placeholders matching expected content shape |
| **Empty** | Show clear empty-state message, never render bare empty containers |
| **Error** | Show inline error message with retry option where possible |

```svelte
<script lang="ts">
  let { actor, isLoading, error }: Props = $props();
</script>

{#if isLoading}
  <div class="skeleton skeleton--abilities" />
{:else if error}
  <div class="error-state">
    <p>Failed to load abilities</p>
    <button onclick={retry}>Retry</button>
  </div>
{:else if !actor}
  <div class="empty-state">No character selected</div>
{:else}
  <AbilityScores {actor} />
{/if}
```

---

## TypeScript Patterns

### Type Imports

Always use `import type` for type-only imports (required by `verbatimModuleSyntax`):

```typescript
// Good
import type { NimbleCharacter } from '#documents/actor/NimbleCharacter.ts';
import { someFunction } from '#utils/helpers.ts';

// Bad - will cause errors
import { NimbleCharacter } from '#documents/actor/NimbleCharacter.ts';
```

### Module Path Aliases

Use configured path aliases for cleaner imports:

```typescript
// Good - use aliases
import type { NimbleCharacterData } from '#types/actor';
import localize from '../../utils/localize.ts';
import { keyPressStore } from '#stores/keyPressStore.ts';

// Avoid - relative paths for cross-directory imports
import type { NimbleCharacterData } from '../../../types/actor';
```

Available aliases:

| Alias | Path |
|-------|------|
| `#documents/*` | `./src/documents/*` |
| `#lib/*` | `./lib/*` |
| `#managers/*` | `./src/managers/*` |
| `#stores/*` | `./src/stores/*` |
| `#types/*` | `./types/*` |
| `#utils/*` | `./src/utils/*` |
| `#view/*` | `./src/view/*` |

### File Extensions in Imports

Include file extensions in ESM imports:

```typescript
// TypeScript files
import { helper } from './helper.ts';
import { NimbleCharacter } from '#documents/actor/NimbleCharacter.ts';

// Svelte components (no extension needed)
import PlayerCharacterSheet from './PlayerCharacterSheet.svelte';
```

### Class Definitions

```typescript
export class NimbleCharacter extends NimbleBaseActor {
  // Static properties first
  static override LOCALIZATION_PREFIXES = ['NIMBLE.Actor'];

  // Override methods with `override` keyword
  override prepareDerivedData(): void {
    super.prepareDerivedData();
    // ...
  }

  // Instance methods
  getRollData(): NimbleCharacterRollData {
    // ...
  }
}
```

A subclass gets each static field and default of the class it extends. When a change sets or changes one, find every class that extends that class (`rg "extends <Class>"`), and check that each one must get the new value. A subclass that must keep the old value sets its own. A review does this check too: the diff does not show a subclass that the change does not touch.

### Data Model Schemas

Use factory functions for reusable schema definitions:

```typescript
// In common.ts
export const abilities = () => ({
  str: new fields.SchemaField({
    value: new fields.NumberField({ initial: 10, integer: true }),
    mod: new fields.NumberField({ integer: true }),
  }),
  // ...
});

// In CharacterDataModel.ts
export class CharacterDataModel extends foundry.abstract.TypeDataModel {
  static override defineSchema() {
    return {
      ...abilities(),
      level: new fields.NumberField({ initial: 1, min: 1, max: 10 }),
    };
  }
}
```

### Utility Functions

Prefer pure functions with clear type signatures:

```typescript
// Good - pure function with explicit types
export function calculateModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

// Good - default export for single-function modules
export default function localize(
  stringId: string,
  data?: Record<string, string>
): string {
  return game.i18n.format(stringId, data);
}
```

### Handling Foundry Globals

Foundry globals (`game`, `CONFIG`, `ui`, etc.) are defined in ESLint and Biome configs. Access them directly:

```typescript
// Good - direct access
const setting = game.settings.get('nimble', 'someSetting');
const { abilityScores } = CONFIG.NIMBLE;

// In Svelte components, often via context or CONFIG
const actor = getContext<NimbleCharacter>('actor');
```

---

## State Management

### Hierarchy of State Solutions

Choose the simplest solution that meets your needs:

1. **Component state** (`$state`) - For UI state within a single component
2. **Props** - For parent-child communication
3. **Context** - For deeply nested component trees
4. **Stores** - For state shared across unrelated components
5. **Document data** - For persistent game data

### Svelte 5 Runes

Use Svelte 5 runes for reactive state:

```svelte
<script lang="ts">
  // Local state
  let count = $state(0);
  let items = $state<string[]>([]);

  // Derived values (computed from other state)
  const doubled = $derived(count * 2);
  const isEmpty = $derived(items.length === 0);

  // Effects (side effects when dependencies change)
  $effect(() => {
    console.log(`Count changed to ${count}`);
  });
</script>
```

### Svelte Stores

For cross-component state, use Svelte's `writable` stores:

```typescript
// stores/keyPressStore.ts
import { writable } from 'svelte/store';

export interface KeyPressState {
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
}

const initialState: KeyPressState = {
  ctrl: false,
  shift: false,
  alt: false,
};

export const keyPressStore = writable<KeyPressState>(initialState);
```

Usage in components:

```svelte
<script lang="ts">
  import { keyPressStore } from '#stores/keyPressStore.ts';

  // Subscribe to store
  const isCtrlPressed = $derived($keyPressStore.ctrl);
</script>
```

### Document Mutations

For persistent data, mutate FoundryVTT documents directly:

```svelte
<script lang="ts">
  const actor = getContext<NimbleCharacter>('actor');

  async function updateHP(newValue: number) {
    await actor.update({ 'system.hp.value': newValue });
  }
</script>
```

---

## Imports and Exports

### Named vs Default Exports

**Named exports** (preferred for most cases):

```typescript
// utils/math.ts
export function add(a: number, b: number): number {
  return a + b;
}

export function multiply(a: number, b: number): number {
  return a * b;
}

// Usage
import { add, multiply } from '#utils/math.ts';
```

**Default exports** (for single-purpose modules):

```typescript
// utils/localize.ts
export default function localize(
  stringId: string,
  data?: Record<string, string>
): string {
  return game.i18n.format(stringId, data);
}

// Usage
import localize from '../../utils/localize.ts';
```

### Import Order

Organize imports in this order, with blank lines between groups:

```typescript
// 1. Type imports
import type { NimbleCharacter } from '#documents/actor/NimbleCharacter.ts';
import type { SpellData } from '#types/item';

// 2. External library imports
import { writable } from 'svelte/store';

// 3. Internal absolute imports (using aliases)
import { keyPressStore } from '#stores/keyPressStore.ts';
import localize from '../../utils/localize.ts';

// 4. Relative imports
import { helper } from './helper.ts';
import ChildComponent from './ChildComponent.svelte';
```

### Re-exports

Use index files sparingly. Prefer direct imports to avoid circular dependencies:

```typescript
// Prefer direct imports
import { NimbleCharacter } from '#documents/actor/NimbleCharacter.ts';

// Avoid barrel exports that can cause circular dependencies
import { NimbleCharacter } from '#documents/actor/index.ts';
```

---

## Styling

### SCSS Organization

```
scss/
├── base/
│   ├── _reset.scss       # CSS reset/normalize
│   ├── _variables.scss   # Design tokens
│   └── _typography.scss  # Font definitions
├── components/
│   ├── _buttons.scss     # Button styles
│   └── _forms.scss       # Form element styles
├── utils/
│   ├── _mixins.scss      # SCSS mixins
│   └── _functions.scss   # SCSS functions
├── vendor/
│   └── foundry/          # Foundry-specific overrides
└── nimble.scss           # Main entry point
```

### Scoped vs Global Styles

**Scoped styles** (in components) - default and preferred:

```svelte
<style lang="scss">
  .hit-point-bar {
    display: flex;
    gap: 0.5rem;
  }
</style>
```

**Global styles** - only in `scss/` directory:

```scss
// scss/components/_buttons.scss
.nimble-button {
  // Global button styles
}
```

### CSS Class Naming

Use descriptive, kebab-case class names:

```svelte
<!-- Good -->
<div class="ability-score-container">
  <span class="ability-score-value">{score}</span>
  <span class="ability-score-modifier">{modifier}</span>
</div>

<!-- Avoid -->
<div class="asc">
  <span class="val">{score}</span>
</div>
```

### CSS Custom Properties

Use CSS custom properties for theming:

```scss
// Define in variables
:root {
  --nimble-primary-color: #4a90d9;
  --nimble-spacing-sm: 0.25rem;
  --nimble-spacing-md: 0.5rem;
}

// Use in components
.component {
  color: var(--nimble-primary-color);
  padding: var(--nimble-spacing-md);
}
```

### Color Contrast and Light/Dark Mode

#### Use Semantic Color Variables

Define colors by their purpose, not their appearance. This enables theme switching and ensures consistent contrast:

```scss
// Define semantic color variables
:root {
  // Surface colors
  --nimble-surface-primary: #ffffff;
  --nimble-surface-secondary: #f5f5f5;
  --nimble-surface-elevated: #ffffff;

  // Text colors
  --nimble-text-primary: #1a1a1a;
  --nimble-text-secondary: #666666;
  --nimble-text-muted: #999999;

  // Interactive colors
  --nimble-interactive: #4a90d9;
  --nimble-interactive-hover: #3a7bc8;

  // Status colors
  --nimble-success: #2e7d32;
  --nimble-warning: #f57c00;
  --nimble-error: #d32f2f;
}
```

#### Light/Dark Mode Support

Define dark mode overrides using Foundry's color scheme selector:

```scss
// Dark mode overrides
[data-theme="dark"] {
  --nimble-surface-primary: #1e1e1e;
  --nimble-surface-secondary: #2d2d2d;
  --nimble-surface-elevated: #333333;

  --nimble-text-primary: #e0e0e0;
  --nimble-text-secondary: #a0a0a0;
  --nimble-text-muted: #707070;

  --nimble-interactive: #6ba3e0;
  --nimble-interactive-hover: #8ab8e8;

  --nimble-success: #66bb6a;
  --nimble-warning: #ffa726;
  --nimble-error: #ef5350;
}
```

#### Color Contrast Requirements

Ensure sufficient contrast for accessibility:

| Text Type | Minimum Contrast Ratio |
|-----------|------------------------|
| Body text | 4.5:1 |
| Large text (18px+ or 14px+ bold) | 3:1 |
| UI components and graphics | 3:1 |

```scss
// Good - sufficient contrast
.label {
  color: var(--nimble-text-primary);  // High contrast for readability
  background: var(--nimble-surface-primary);
}

// Good - muted text only for non-essential info
.hint {
  color: var(--nimble-text-muted);  // Lower contrast acceptable for hints
}

// Avoid - hardcoded colors that break in dark mode
.label {
  color: #333;  // Will be invisible on dark backgrounds
}
```

#### Best Practices

1. **Never hardcode colors** - Always use CSS custom properties
2. **Test both modes** - Verify UI is readable in light and dark themes
3. **Use semantic names** - Name variables by purpose (`--text-primary`) not appearance (`--dark-gray`)
4. **Maintain contrast** - Ensure text remains readable against its background in both modes
5. **Consider hover states** - Interactive elements need visible hover feedback in both modes

---

## Testing

### Test File Location

Place tests in a `__tests__` folder next to the code they test, with a `.test.ts` suffix. `src/__tests__/testLayout.test.ts` fails on a test outside `__tests__`.

```
src/utils/
├── isCombatantDead.ts
└── __tests__/
    └── isCombatantDead.test.ts
```

Shared helpers and integration tests go in the `tests/` directory:

```
tests/
├── fixtures/          # Test data
├── mocks/             # Mock implementations
└── integration/       # Integration tests
```

### Write Meaningful Tests

Tests should verify logic and behavior, not just that code runs without crashing.

**Avoid shallow existence checks:**

```typescript
// Bad, no assertions about behavior
it('renders', () => {
  const result = calculateModifier(10);
  // Test passes but doesn't verify anything useful
});

// Bad, just checking it doesn't throw
it('works', () => {
  expect(() => isCombatantDead(combatant)).not.toThrow();
});
```

**Test specific behavior, state transitions, and edge cases:**

```typescript
// Good, tests specific behavior
describe('calculateModifier', () => {
  it('returns 0 for ability score of 10', () => {
    expect(calculateModifier(10)).toBe(0);
  });

  it('returns negative modifier for scores below 10', () => {
    expect(calculateModifier(8)).toBe(-1);
    expect(calculateModifier(6)).toBe(-2);
  });

  it('returns positive modifier for scores above 10', () => {
    expect(calculateModifier(12)).toBe(1);
    expect(calculateModifier(18)).toBe(4);
  });
});
```

### Test Structure

Use Vitest with descriptive test names:

```typescript
import { describe, expect, it } from 'vitest';
import { isCombatantDead } from './isCombatantDead.ts';
import { createCombatantFixture } from '../../tests/fixtures/combatant.ts';

describe('isCombatantDead', () => {
  it('returns true when wounds equal max wounds', () => {
    const combatant = createCombatantFixture({
      wounds: { value: 3, max: 3 },
    });

    expect(isCombatantDead(combatant)).toBe(true);
  });

  it('returns false when wounds are below max', () => {
    const combatant = createCombatantFixture({
      wounds: { value: 1, max: 3 },
    });

    expect(isCombatantDead(combatant)).toBe(false);
  });
});
```

### What to Test

| Category | Examples |
|----------|----------|
| **State transitions** | Open/close workflows, mode changes, form state |
| **Business logic** | Game rules, damage calculations, resource management |
| **Edge cases** | Null inputs, boundary values, empty arrays |
| **Validation rules** | Input validation, error conditions |
| **Data transformations** | Model preparation, data parsing, formatting |

**Example, testing state transitions:**

```typescript
describe('HitDiceManager', () => {
  it('reduces available hit dice when spent', () => {
    const manager = new HitDiceManager(character);
    const initialCount = manager.getAvailableCount('d8');

    manager.spend('d8', 1);

    expect(manager.getAvailableCount('d8')).toBe(initialCount - 1);
  });

  it('restores hit dice on long rest', () => {
    const manager = new HitDiceManager(character);
    manager.spend('d8', 2);

    manager.onLongRest();

    expect(manager.getAvailableCount('d8')).toBeGreaterThan(0);
  });
});
```

**Example, testing edge cases:**

```typescript
describe('getActorHpValue', () => {
  it('returns null for undefined actor', () => {
    expect(getActorHpValue(undefined)).toBeNull();
  });

  it('returns null for null actor', () => {
    expect(getActorHpValue(null)).toBeNull();
  });

  it('returns null when HP is NaN', () => {
    const actor = createActorFixture({ hp: NaN });
    expect(getActorHpValue(actor)).toBeNull();
  });

  it('returns 0 for actors at zero HP', () => {
    const actor = createActorFixture({ hp: 0 });
    expect(getActorHpValue(actor)).toBe(0);
  });
});
```

### What Not to Unit Test

- Svelte component rendering (use manual testing in FoundryVTT)
- FoundryVTT API calls (mock at integration level)
- Simple getters/setters with no logic

### Tests That Add Nothing

A cleanup in December 2026 removed 66 tests of these kinds. Do not add new ones. A reviewer flags them.

- **A shared check tested again through each caller.** When one module owns a decision, test it once in that module. Examples: the active-GM gate in `src/hooks/ruleEvents.ts`, the player-client gate in the `src/utils/chat/cardOperations.ts` listener, and the shared sheet intents in `performSheetIntent`. A caller's test checks only what the caller adds, for example which event goes to which rule method.
- **The same branch with a different value.** A new case must reach a new branch, an edge value or a new outcome. `'1d6'` and `'1d6+2'` on the same path test the same thing. So does a predicate stub of size 0 in a test named "predicate passes".
- **A view model and its component with the same input.** Test the outcome once. If a component test renders the view and finds the text, do not also test the key that the view model returns.
- **Registration only.** A test that only checks that `Hooks.on` got a hook name, or that a handler is defined. Call the handler and check what it does.
- **A forwarder.** A function that only calls another module gets no test of its own. Test the module it calls.
- **"Does not throw".** Assert the result: the state, the update payload or the message.
- **Code that only a test calls.** If a test is the only caller of an export, remove the export and the test.

### One Test File per Module

Add a new case to the module's existing test file. Each test file pays the setup cost again, and an isolated file pays the most (see below). Make a second file only when it needs a different setup.

### Shared Setup

Before you write a setup block, look for a helper in `tests/fixtures/` and `tests/mocks/`. When a third test file needs the same block, move the block to `tests/fixtures/`. A helper makes new objects on each call and keeps no module-level state, because test files share the module cache.

### Shared and Isolated Test Files

`vite.config.mts` has two Vitest projects:

- **shared** (`isolate: false`) holds most files. Files that run in one worker share one module cache. Before each file, `tests/setup.ts` restores `CONFIG`, `game`, `ui`, `foundry`, `Hooks`, `CONST` and the injected test dependencies from a snapshot (`tests/globalSnapshot.ts`). It also resets mocks, stubbed globals and timers.
- **isolated** holds each file that calls `vi.mock`, `vi.doMock`, `vi.unmock`, `vi.doUnmock`, `vi.resetModules` or a `register*(` function, or that replaces `Hooks`. `NEEDS_ISOLATION_PATTERN` finds these files, so you do not list them. An isolated file loads the app again, so it is slow. If a module has injected dependencies (`testDependencies`, `useItemStepDependencies`), replace those instead of using `vi.mock`.

The snapshot does not reset module-level state in `src`, for example a cache or a "registered" flag. If a test changes that state, the test must reset it, or the next file sees the change. To find a leak between files, run the files in a random order: `pnpm vitest run --sequence.shuffle.files`. The output shows the seed. `--sequence.seed=<seed>` runs the same order again.

---

## FoundryVTT Integration

### Document Classes

Extend Foundry's base classes with proper typing:

```typescript
export class NimbleCharacter extends NimbleBaseActor {
  // Use override for inherited methods
  override prepareDerivedData(): void {
    super.prepareDerivedData();
    this._prepareCharacterData();
  }

  // Private methods with underscore prefix
  private _prepareCharacterData(): void {
    // ...
  }

  // Public API methods
  async applyDamage(amount: number): Promise<void> {
    // ...
  }
}
```

### Hooks

Register hooks in dedicated files under `src/hooks/`:

```typescript
// hooks/init.ts
export function registerInitHooks(): void {
  Hooks.once('init', () => {
    // Initialization logic
  });
}

// hooks/ready.ts
export function registerReadyHooks(): void {
  Hooks.once('ready', () => {
    // Ready logic
  });
}
```

**Custom (system-namespaced) hooks must derive their name from `SYSTEM_ID`.** Foundry namespaces nothing for you here, but the dev rolling release runs under a different id (`nimble-dev`), so a hardcoded `'nimble.X'` string makes emitters and listeners silently stop matching. Use `systemHookName('suffix')` from `#system` on **both** sides:

```typescript
import { systemHookName } from '#system';

// Emit (system/document/manager code)
Hooks.callAll(systemHookName('damageApplied'), payload);

// Listen (hooks/, Svelte state files)
Hooks.on(systemHookName('damageApplied'), handler);

// Subsystem emit helpers build their own infix the same way, e.g.
// dicePoolHooks.ts: systemHookName(`dicePool.${hook}`)
// listeners then use systemHookName('dicePool.changed') directly.
```

Never write a literal `'nimble.X'` hook string. `src/utils/__tests__/systemId.test.ts` fails the build if you do.

### Sheet Registration

Define sheet classes that bridge Foundry and Svelte:

```typescript
// documents/sheets/PlayerCharacterSheetV2.ts
export class PlayerCharacterSheetV2 extends SvelteApplicationMixin(
  foundry.applications.api.DocumentSheetV2
) {
  static override DEFAULT_OPTIONS = {
    classes: ['nimble', 'sheet', 'actor', 'character'],
    position: { width: 750, height: 700 },
    window: { resizable: true },
  };

  override _getSvelteComponent() {
    return PlayerCharacterSheet;
  }
}
```

Register a new sheet in `src/hooks/registerSheets.ts`, not in `src/hooks/init.ts`. The unit test setup runs `init` but not `registerSheets`, so a test that does not use a sheet does not load the Svelte sheets.

### Localization

Always use localization for user-facing strings. Import the `localize` utility using relative paths:

```typescript
import localize from '../utils/localize.ts';

// Simple string
const label = localize('NIMBLE.AbilityStr');

// With interpolation
const message = localize('NIMBLE.DamageRoll', { amount: '10' });
```

In Svelte templates:

```svelte
<script lang="ts">
  import localize from '../../utils/localize.ts';
</script>

<label>{localize('NIMBLE.HitPoints')}</label>
```

### Rolls Written Onto an Existing Chat Message

Dice So Nice does not animate a roll that `message.update({ rolls })` writes in place of another, and it does not know about the card's own result tiles. Throw the dice with `showDiceAnimation` (`src/utils/rolls/showDiceAnimation.ts`) **before** the write, so the card shows the result after the dice land. When the write adds a roll to the message, spread `SKIP_DICE_SO_NICE` into it, or Dice So Nice throws the same roll a second time:

```typescript
await roll.evaluate();
await showDiceAnimation(roll, message.id ?? undefined);
await message.update({ rolls: [...], ...SKIP_DICE_SO_NICE });
```

`showDiceAnimation` does nothing without Dice So Nice, does not wait on a hidden tab, and stops waiting after 10 seconds. While a card waits for a reroll's dice, its result tile shows a tumbling die on every client (`src/utils/reroll/rerollRolling.svelte.ts`).

### Configuration

Define system constants in `src/config.ts`:

```typescript
export const NIMBLE = {
  abilityScores: {
    str: 'NIMBLE.AbilityStr',
    dex: 'NIMBLE.AbilityDex',
    // ...
  },
  damageTypes: {
    slashing: 'NIMBLE.DamageSlashing',
    // ...
  },
};
```

---

## Code Quality Checklist

### Before Committing

- [ ] `pnpm check` passes (format, lint, type-check, tests)
- [ ] No circular dependencies introduced
- [ ] New code follows existing patterns
- [ ] Svelte components use TypeScript (`lang="ts"`)
- [ ] Props types defined in separate `.d.ts` files
- [ ] File names follow conventions
- [ ] Imports use path aliases where appropriate
- [ ] No hardcoded user-facing strings (use localization)
- [ ] Tests added for new utility functions

### Pre-Review Extraction Checks

Use these rules as a pre-review gate. They help keep files focused by extracting shared code into the right locations.

**Types:**
- [ ] An exported type that other files use sits beside the code it belongs to, or in `types/` when no one module owns it (AGENTS.md One Export Per File)
- [ ] Prop types for components are in separate `.d.ts` files

**Constants:**
- [ ] No magic numbers or repeated literals → extract to `config.ts` or a constants file
- [ ] Policy values that affect behavior (page sizes, timeouts, thresholds) are named constants

**Utilities:**
- [ ] Pure helpers used by 2+ files are extracted to `src/utils/`
- [ ] Cohesive clusters of related helpers are in a single module (not micro-files)

**Components:**
- [ ] Components used by 2+ features are in `src/view/components/`
- [ ] Large components (500+ lines) are split into sub-components

**State:**
- [ ] Loading, empty, and error states are handled
- [ ] No duplicated state management logic → extract to a store if shared
- [ ] Components whose `<script>` block logic exceeds 30 lines have state extracted to a co-located `.svelte.ts` file
- [ ] `.svelte.ts` extension is only used for files that contain runes (`$state`, `$derived`, `$effect`)

---

## Quick Reference

### Component Template

```svelte
<script lang="ts">
  import type { MyComponentProps } from '../../types/components/MyComponent.d.ts';
  import ChildComponent from './ChildComponent.svelte';
  import { getContext } from 'svelte';
  import localize from '../../utils/localize.ts';

  let { value, onChange }: MyComponentProps = $props();

  const actor = getContext<NimbleCharacter>('actor');

  let localState = $state(false);
  const derived = $derived(value * 2);

  function handleClick() {
    onChange?.(derived);
  }
</script>

<div class="my-component">
  <ChildComponent {value} />
  <button onclick={handleClick}>
    {localize('NIMBLE.Action')}
  </button>
</div>

<style lang="scss">
  .my-component {
    display: flex;
    gap: var(--nimble-spacing-md);
  }
</style>
```

### Utility Function Template

```typescript
/**
 * Brief description of what this function does.
 */
export function myUtility(input: InputType): OutputType {
  // Implementation
}
```

### Store Template

```typescript
import { writable } from 'svelte/store';

export interface MyStoreState {
  // State shape
}

const initialState: MyStoreState = {
  // Initial values
};

export const myStore = writable<MyStoreState>(initialState);
```

---

## Shared Code Inventory

> **Note:** This list is a snapshot. Check the actual directories for the current inventory before creating something new.

### Shared Utilities

| Utility | Location | Purpose |
|---------|----------|---------|
| `SYSTEM_ID`, `SYSTEM_PATH`, `systemHookName()` | `src/utils/systemId.ts` (alias: `#system`) | Build-time-baked system id from `public/system.json`, the `systems/<id>` path prefix, and a helper that namespaces custom hook names (`systemHookName('damageApplied')` → `<id>.damageApplied`). Use for every flag scope, flag-object key, settings namespace, sheet/keybinding registration, asset path, and custom hook name — never hardcode `'nimble'`. The dev rolling release rebuilds under a different id (`nimble-dev`). Enforced by `src/utils/__tests__/systemId.test.ts` |
| `summonImageKey()`, `summonImageOf()` | `src/utils/summons/summonImage.ts` | Store and read a hero’s chosen companion image by summon identifier for the sheet and token badge. |
| `localize()` | `src/utils/localize.ts` | Format i18n strings with optional interpolation |
| `signedNumber()`, `spacedSignedNumber()` | `src/utils/signedNumber.ts` | A modifier with its sign and no space: `+3`, `+0` or `−1`. The sign of a term in a sum, with a space: `+ 3` or `− 1`. Both use the true minus sign (U+2212) |
| `keyedQueue()` | `src/utils/keyedQueue.ts` | Tasks that run one at a time per key, each after the one before it settles (also when it threw): `run(key, task)` gives the task's result, `settled(key)` waits for the queue, `forget(matches)` drops keys |
| `runReaction()`, `queueCardWrite()`, `withUsed()`, `incomingReactionsOf()` | `src/utils/chat/reactionRun.ts` | One write in flight per chat card on this client, keyed by message id. `runReaction()` uses a reaction on the GM client: the GM gate, one run per lock key at a time (each kind gives its own key), the card's queue, the named entry checked again, and the refusal to the one who asked. The kind gives only its checks and work. `queueCardWrite()` is a write in the same queue with no request: a Defend toggle, the damage apply, or a target add on the client that clicked, which reads the card when its task runs. `withUsed()` stamps entries used |
| `defineCardOperation()`, `mayActFor()`, `mayActHere()`, `rejectCardRequest()`, `registerCardSocketListener()` | `src/utils/chat/cardOperations.ts` | Every command on a chat card that only the primary active GM may write. `defineCardOperation({ type, parse, run })` gives its request function: a GM runs it at once, a player's request goes over the system socket and one listener parses and runs it on the primary GM. `mayActFor()` is the permission rule on the GM (a GM, not over the socket, or an owner of the actor); `mayActHere()` is the same rule for this client's controls, also the one check for a button on an Events line that the holder's owner or a GM uses. `rejectCardRequest()` tells the asking client why. Never add a socket handler of your own for a card command |
| `DEFAULT_MISS_THRESHOLD` | `src/utils/damage/missThreshold.ts` | Normal highest primary-die result that counts as an attack miss; shared by roll construction, outcome detection, and tooltip styling |
| `applyConditionToActor()` | `src/utils/actor/applyConditionToActor.ts` | The shared path for applying a condition from chat cards and condition rules: dedupes against a condition the target already has, fires the blocking `preApplyCondition` hook that condition immunity listens on, creates the effect with a recorded `origin` (the causing item, falling back to the causing actor), an optional duration and optional system flags, then fires `conditionApplied`. A caller that passes `replaces` names the instances this application supersedes and takes over the dedupe decision: they are removed in a single `deleteDocuments` call once the hook has allowed it, and restored if creation fails or is refused. `Actor#toggleStatusEffect` cannot record an origin, so this mirrors its internals instead. Not yet universal: `src/hooks/automaticConditions.ts` still applies derived conditions through `toggleStatusEffect` with its own immunity check |
| `applyEffectToActor()`, `applyEffectHere()`, `payloadFromEffect()`, `payloadFromCondition()`, `registerApplyEffectQuery()` | `src/utils/actor/applyEffectToActor.ts` | Put a timed effect on a creature: a copy of an item's own effect (`payloadFromEffect`, with the upcast raises of its rules and Lasts Until added, then the Escape DC and rule formulas worked out from the user), or a condition with its Lasts Until (`payloadFromCondition`). `applyEffectToActor()` applies it on this client when the user owns the target, else through the active GM; a copy from the same origin replaces the one on the creature only when it lasts longer. It gives the effect's temp HP, and says when the holder kept its own temp HP because the new amount was not more |
| `giveWounds()`, `woundsGiven()`, `takeBackWounds()`, `registerGiveWoundsQuery()` | `src/utils/actor/giveWounds.ts` | Give a creature N Wounds, after pending-Wound rules can stop, lower, or redirect them, capped at the max of its track. A creature with no Wound track (a monster) changes nothing and gives `{ actorName, noTrack: true }`. The owner writes it; another user asks the active GM. Gives back `{ actorName, before, after }`, or null when no GM took it. `woundsGiven()` reads how many a record gave; `takeBackWounds()` takes up to that many off a creature the user owns, never below 0, and does not ask the pending rules. A voluntary Wound cost does not come through here |
| `alterPendingWound()` | `src/utils/wounds/pendingWound.ts` | How many of a pending number of Wounds land. A stopped Wound still runs `onWound` once each. Lower and set do not. Redirects are returned for `giveWounds` to give to someone else. This does not write the Wound |
| `resolveWouldDropToZero()` | `src/utils/wounds/wouldDropToZero.ts` | What happens when HP would fall from above 0 to 0. Preventing the drop writes no HP and grants no Wound from that drop. Floor leaves the creature at 1 HP. An attack-only rule does not match a drop that is not an attack. A charge pool spends when the change sticks |
| `woundsHealedOnSafeRest()` | `src/utils/wounds/safeRestWounds.ts` | How many Wounds a safe rest heals. 1 when no rule says otherwise, never more than the creature has, and never below 0 |
| `rulesWatching()` | `src/utils/wounds/rulesWatching.ts` | Rules of one type on a creature, then the same rules on allies that watch allies, in priority order |
| `askOwner()`, `registerAskOwnerQuery()` | `src/utils/wounds/askOwner.ts` | A yes or no question about a Wound or a drop, asked on the client of the player who owns the creature. This client asks when that player is this user or is not online. A closed dialog or no answer is a no. A `useItem` question opens the roll window of an item instead, and is a yes only when the item was used |
| `woundSourceOfMessage()`, `woundSourceOfCard()`, `woundSourceOfUuid()` | `src/utils/wounds/woundSource.ts` | Who caused a Wound: the actor that speaks a chat card, else the speaker's name, or the actor with a uuid |
| `damageCardIsCritical()` | `src/utils/damage/damageCardIsCritical.ts` | Whether the chat card with this id is a crit that hit |
| `offerWoundMove()` | `src/utils/wounds/offerWoundMove.ts` | Offers the creature a free move after a pending Wound or a drop to 0 HP changes. Away from an attacker uses that attacker's token as the source. Nothing is posted when the creature who moves has no token. A missing attacker token offers any direction |
| `damageCardIsAttack()` | `src/utils/damage/damageCardIsAttack.ts` | Whether the chat card with this id is an attack: one that can hit, crit, or miss |
| `stepRecipients()`, `cardTargets()`, `cardUser()` | `src/utils/chat/applyEffectFromCard.ts` | The creatures a card step goes to: its user for a `self` step, else the card's own targets (never the canvas selection) |
| `DocLink`, `LinkedPart`, `docLink()`, `linkedParts()`, `linkedText()`, `partsText()`, `linkedDocument()` | `src/utils/documents/docLink.ts` | A document name that a card shows (`{ name, uuid? }`), and a localized sentence split at its placeholders so a name in it can be a link (`linkedParts(key, data)`, the same split as `windowPhrase`). `linkedText()` and `partsText()` are the plain text twins for an aria-label, a `data-tooltip` or a button. `linkedDocument()` is the one link test: the uuid resolves on this client with `fromUuidSync`, the user has LIMITED permission, and it is not an object that is not identified; else the name stays plain. Render with `LinkedText` or `DocumentLink`, never an anchor of your own |
| `EQUIPPABLE_OBJECT_TYPES` | `src/utils/equippableObjectTypes.ts` | The object types that a hero equips (weapon, armor, shield): the equip toggle switches their rules, and a Granted Spell from one lasts while it is equipped |
| `isNonEquippableObject` | `src/utils/equippableObjectTypes.ts` | An object that is not a weapon, armor or shield: it works while the hero has it, also stowed |
| `equipToggleRules` | `src/utils/equipToggleRules.ts` | The rules an object's equip toggle writes; a non-equippable object keeps the rule types that work while not equipped (`worksWhileNotEquipped`) on |
| `shownItemName()` | `src/utils/documents/shownItemName.ts` | An item's name as the table sees it: an object that is not identified gives its unidentified name. Use it for any item name a card or a rule shows |
| `userItemName()` | `src/utils/documents/userItemName.ts` | An item's name as the current user sees it: the GM gets the real name, a player what `shownItemName()` gives. Use it for any item name a sheet or dialog shows |
| `userItemDescription()` | `src/utils/documents/userItemDescription.ts` | An item's description HTML as the current user sees it: a player gets an unidentified object's unidentified text |
| `cardMeta()` | `src/view/chat/cardMeta.ts` | The meta line under an item card's title, as `LinkedPart`s for `CardBodyHeader`'s `subheading`: the outcome (Hit, Miss, Critical Hit, Healing with `showsHealing`), the weapon a feature attacked with ("Hit with Longsword"), and the feature the attack was made through ("Hit (Coordinated Strike!)"), each name a link. Pass `messageDocument.reactive`. Every item card builds its meta with it |
| `cardEventLink()`, `effectUuidOn()` | `src/utils/chat/cardEventLink.ts` | The `{ link: { name, uuid } }` value of an Events line (`CardEventLink` in `types/cardEvent.d.ts`), and the uuid of an effect on a creature from the holder uuid and the effect id. A producer that knows the document passes it; stored lines with plain names still read |
| `watchItemEffects()` | `src/view/dataPreparationHelpers/watchItemEffects.ts` | A read of an item's effects in `$derived` or a template runs again when one of its effects is made, changed or deleted |
| `stepButton()` | `src/view/chat/components/stepButton.ts` | The button of a card step row that waits for a click (Apply to you, or to the targets, off with no recipient), or null for a user who may not apply it |
| `cardTargetTokens()` | `src/utils/chat/cardTargetTokens.ts` | A card's target tokens, one for each actor |
| `giveWoundsFromCard()`, `giveWoundsOnCard()`, `appliedWounds()` | `src/utils/chat/woundFromCard.ts` | A Wound step on a card: give its Wounds to the card's targets or user, and record each creature under `flags.<id>.appliedWounds.<nodeId>.<uuid with _>`, so the row shows "On ..." and a rule's automatic path and the button never give them twice |
| `effectsToEnd()`, `NEVER_ENDED` | `src/utils/actor/endConditions.ts` | The creature's own effects that an End Conditions step ends, each whole: every negative condition (`CONFIG.NIMBLE.conditionNegativeConditions`), or the listed ones and the statuses that count as them. Never the states the system sets (`NEVER_ENDED`), and, with Linked Conditions on, not a Hampered that another condition on the creature gives |
| `hasWorkingCondition()`, `isDormantCondition()`, `dormantStatuses()`, `conditionsMadeDormant()`, `isDormantConditionRule()`, `refreshDormantTokenStatuses()`, `DormantConditionData` | `src/utils/actor/dormantConditions.ts` | Dormant conditions: a condition that a Condition Immunity rule with "Also when you already have it" keeps on the creature and makes do nothing. Read a condition that changes play with `hasWorkingCondition()`, not `statuses.has()`. The actor's prepare writes `system.dormantImmunities` and `system.dormantConditions` |
| `sizeOf()`, `isLargerThan()` | `src/utils/actor/creatureSize.ts` | A creature's current size (also during a Transformation), and whether a size is larger than another in the order of `CONFIG.NIMBLE.sizeCategories`. An unknown size is never larger |
| `endConditionsFromCard()`, `endedConditions()` | `src/utils/chat/endConditionsFromCard.ts` | An End Conditions step on a card: end its effects on the targets or the user through `endEffects()` with the card as host (an ended line with Undo each), and record `{ actorName, ended }` per creature under `flags.<id>.endedConditions.<nodeId>`. No record when no GM took the ends |
| `endEffects()`, `undoEndedEffect()` | `src/utils/lastsUntil/endEffects.ts` | The one end path of Timed Effects: the active GM deletes the effects and writes an ended line with Undo for each, on the host card (`hostId`) or the card of the moment, or in place of a waiting line (`replaces`). Another client asks the active GM. `endEffects()` gives back whether the GM took the ends (false with no GM online). A moment does not call it directly: with Feature Effects off, the effects wait for End (`endOrWaitEffects()`), and the click ends them here. `undoEndedEffect()` puts the effect back without the record of its waiting lines |
| `endOrWaitEffects()`, `endEffectsAt()` | `src/utils/lastsUntil/endEffectsAt.ts` | What a moment does to the effects it reaches: with Feature Effects on, `endEffects()`; off, `waitEndEffects()`. `endEffectsAt()` reads what a check ends, counts its turn for the effects that stay, and ends or waits one check at a time |
| `waitEndEffects()`, `withoutEndWaits()` | `src/utils/lastsUntil/waitEndEffects.ts` | Feature Effects off: each effect a moment reached gets a waiting line with End where its ended line would go, and nothing ends. A one-time moment (`once`) gives each of an effect's ends one line, recorded on the effect by `reachedEndKey()` (`src/utils/lastsUntil/effectEndsAt.ts`); an event gives a line each time. `withoutEndWaits()` drops that record from a copy that is put back |
| `waitingEndLine()` | `src/utils/lastsUntil/waitingEndLine.ts` | The waiting line of one effect, with End and the cause its ended line would have. An Escape line carries its roll card (`escapeRollId`) |
| `EndMoment`, `postEnded()`, `withEndedBy()`, `endedByOf()`, `sourceNameOf()` | `src/utils/lastsUntil/endLines.ts` | Where the lines of an end go and why: the host card, else the card of the moment, which keeps the readers of a whispered host card. The first line can take the place of a waiting line. Shared by the end path and the waiting path |
| `endWaiting()`, `canEndWaiting()`, `registerEndWaitingQuery()` | `src/utils/lastsUntil/endWaiting.ts` | End on a waiting line, by the holder's owner or a GM. The active GM marks the line, then ends the effect through `endEffects()` (an Escape through `escapeOnEnd()`, with its damage); an end that did not take puts the line back while it is still marked. An effect that is gone already makes the line say so |
| `runMarked()`, `activeGmLine()`, `LineCard` | `src/utils/chat/lineClick.ts` | A button on an Events line. `runMarked()` marks the line first, only while it is in its state, so of two clicks one acts, and puts it back on an error while it is still marked. `activeGmLine(queryName, actHere)` gives `click()` (the active GM acts, another client asks it) and `register()` (the query) |
| `shouldListCondition()` | `src/utils/shouldListCondition.ts` | Whether a condition belongs in a condition picker. Every condition is registered in `CONFIG.statusEffects`, since Foundry validates a status id against that list before it will build the effect, so hiding one is a display decision taken here instead. A monster condition (`CONFIG.NIMBLE.monsterConditions`, read in this file) is listed only once the creature already carries it, so it stays out of the way but can still be seen and cleared. A condition the set does not mention is listed, so a GM's custom conditions stay pickable. Called by the token HUD, `prepareActorConditions()`, and `effectConditionOptions()` on the effect sheet. The Effects tab reaches it only through `prepareActorConditions()` |
| `everyActor()` | `src/utils/actor/everyActor.ts` | Every actor of the world, each once: the world actors, then the actors of unlinked tokens in all scenes. It makes the actor of each unlinked token, so use it only where all of them must be read |
| `hasNoOwnDelta()`, `giveOwnDeltas()` | `src/utils/tokens/ownDelta.ts` | An unlinked token with no own data (`delta` is null), and the one write that gives each such token in the scenes an empty one. Foundry v14 loses the `system` of the first write to a token that has no own data, so a new token gets it when it is made and the active GM gives it to old ones at the start |
| `heldActorUuidOf()`, `heldActorFlags()`, `heldActorOf()` | `src/utils/actor/heldActor.ts` | The reader and writer of the effect flag that ties an effect to the creature they hold, so a Lasts Until moment with the `held` subject can find them ("until the creature they hold dies"). Written when the rule that applies the condition knows that creature, read by `effectSubject()` and by the holder sheet's Lasts Until line. `heldActorOf()` is the one lookup of the creature from the flag |
| `rulesOfEffect()` | `src/utils/documents/rulesOfEffect.ts` | The rules of an effect: its prepared rules, else its rule data (an effect that is not prepared, or is gone). Each rule reader filters the list by type |
| `firstItemEffect()` | `src/utils/actor/firstItemEffect.ts` | The effect an item gives: its first effect that is not applied to its owner (`transfer: false`), or null |
| `applyLevel()`, `undoLevel()`, `resetToLevelOne()`, `subclassIdsUndone()` | `src/utils/actor/levelStep.ts` | The level step: one level up or down on plain data. It takes the actor, the class, the choices and the HP roll, and gives the actor and class updates, the items to make (with the ids they keep) and to remove, and the history entry. Undo takes back what the entry recorded; an entry from before `subclassId`, `schoolChoices` and `hpFollowingMax` were recorded falls back to the older rules. `resetToLevelOne()` is the history check of a level that has no entry. The character document only rolls, asks and writes |
| `applyCasterConcentration()`, `concentrationsEndedBy()` | `src/utils/actor/concentration.ts` | Concentrating lasts the Duration of the card's activation (with its upcast), else the item's. The concentration track model, shared by item activation (applies the condition on cast), `NimbleBaseActor#toggleStatusEffect` (asks which track to end when two are held) and `ConcentrationTrackRule` (publishes the schools it names). A `concentrationTrack` rule divides the caster's single concentration into named tracks rather than adding to it, so a cast claiming the default track ends every track and a named track also ends the default one. `applyCasterConcentration()` gives the outcome and, when it put concentration on, the step that takes it back |
| `isCombatStarted()` | `src/utils/combat/isCombatStarted.ts` | Determine whether a combat encounter has started |
| `isCombatantDead()` | `src/utils/combat/isCombatantDead.ts` | Check if a combatant is dead based on HP/wounds |
| `combatantActionMutationQueue` | `src/utils/combat/combatantActionMutationQueue.ts` | Serialize combatant action/reaction updates and clear combat-scoped pending entries |
| `queueCombatantMutationWithFreshDocument()` | `src/utils/combat/queueCombatantMutationWithFreshDocument.ts` | Queue a mutation and re-resolve the combatant document to avoid stale references |
| `attacksMadeThisTurn()`, `recordAttack()` | `src/utils/combat/rushedAttacks.ts` | Count the attacks of an actor on its own turn, for Rushed Attacks |
| `requestCombatantActionDelta()` | `src/utils/combat/requestCombatantActionDelta.ts` | Apply a combined current/pending action adjustment to a character combatant — direct for GMs/owners, relayed to the active GM over the system socket otherwise |
| `getPendingActionsLocalizationKey()` | `src/utils/combat/pendingActionWording.ts` | Pick the singular or plural localization key describing a combatant's pending action adjustment, so the character sheet and the combat tracker word it identically |
| `getPrimaryActiveGmId()` | `src/utils/getPrimaryActiveGmId.ts` | User id of the single GM client that executes relayed socket requests (designated active GM, falling back to any connected GM), or `null` when no GM is connected |
| `askActiveGm()` | `src/utils/askActiveGm.ts` | Run a registered query on the active GM's client, for a change this user cannot make. Warns when no GM is online |
| `collectGrantedActionOffers()`, `requestGrantedActionOfferUse()` | `src/utils/combat/grantedActionOffers.ts` | Granted-activation offers on activation chat cards — build offers from an item's `grantActivation` rules at use time, and consume an offer (direct for GMs, relayed to the active GM over the system socket otherwise) |
| `getActorHpValue()` | `src/utils/combat/isCombatantDead.ts` | Get an actor's current HP value |
| `getActorWoundsValueAndMax()` | `src/utils/combat/isCombatantDead.ts` | Get an actor's wounds value and max |
| `calculateRollMode()` | `src/utils/rolls/calculateRollMode.ts` | Determine roll mode based on modifier keys |
| `getRollFormula()` | `src/utils/rolls/getRollFormula.ts` | Build roll formula strings |
| `cardAttackOutcome()`, `cardAttackRollMode()` | `src/utils/rolls/cardAttackOutcome.ts` | The outcome of the attack on an item card as triggers read it, and its advantage or disadvantage as it is now, after any reroll or change |
| `conditionRollModes()`, `ConditionCreature` (type, `types/conditionRollMode.d.ts`) | `src/utils/rolls/conditionRollModes.ts` | The conditions of the roller and of an attack's only target that change a roll's roll mode, one line per condition with its step, whether it starts on, and what the table decides (Frightened, an unknown taunter). The one source of these rules for every roll path |
| `attackConditionLines()`, `conditionDelivery()` | `src/utils/rolls/attackConditionLines.ts` | The condition lines of an attack from its activation: none when it is not an attack, no target lines for an area. `conditionDelivery()` reads melee or ranged from the attack type, or from a spell's Range or Reach property |
| `appliedConditionRollModes()`, `tickedConditionRollModes()`, `rollModeWithoutConditions()`, `withConditionSources()` | `src/utils/rolls/appliedConditionRollModes.ts` | Put condition lines on a roll: the lines that start on (no window), the ticked lines (a window), a window's slider without its ticks, and roll mode sources with one source per step |
| `openRollModeTicks()`, `tickRollMode()`, `MAX_ROLL_MODE` | `src/utils/rolls/rollModeTicks.ts` | Ticks that move the Roll Mode slider by their value, clamped at its ends; an untick gives back what the tick took |
| `conditionRollModeLabel()`, `conditionRollModeTag()` | `src/utils/rolls/conditionRollModeText.ts` | The words of a condition line in a roll window and on a card tag |
| `checkFormulaReferences()`, `ruleOwner()`, `poolOwner()` | `src/utils/rolls/formulaReferences.ts` | Warn the item owner once about an `@` reference in a homebrew formula that the actor's roll data has no value for (Foundry reads it as 0). Call it wherever a rule or item formula is resolved against roll data; pass the values the caller sets for that formula only (`@spent`, `@speed`, `@n`, `@sum`) as `extraRollData`. A rule calls its `checkReferences()`, and `resolveFormula()` does it already |
| `getDamageTypeLabel()` | `src/utils/damage/getDamageTypeLabel.ts` | Localized display name for a damage type key, falling back to the key itself |
| `decideFirstAttackHalve()`, `readFirstAttackHalveStamp()`, `rememberFirstAttackHalve()`, `currentFirstAttackCombatId()` | `src/utils/damage/firstAttackHalve.ts` | Whether an attack is the first against a creature since its turn started, so it is halved. The first attack card that targets the creature writes the stamp, hit or miss |
| `dealDamage()`, `tookDamage()`, `damageTypesOf()` | `src/utils/damage/damageTaken.ts` | Damage that a creature takes, once each time. `dealDamage()` deals damage that does not come from Apply Damage on a card (a ricochet, a cost, damage back), then calls `tookDamage()`. `tookDamage()` is what taking damage sets off: the end of "until they take damage", the saves of Save on an Event, and Charged from lightning. Every new way to deal damage uses one of them. A change of HP by hand, healing, a rest and Undo never do. `damageTypesOf()` is the types of the parts that got through |
| `offerHalfDamageOnKill()` | `src/utils/damage/halfDamageOnKill.ts` | When an attack with this rule drops a creature to 0 HP, offers half the rolled damage, rounded down, to another creature within reach of the attacker's token. Declining deals nothing |
| `getSpellSchoolLabel()`, `getSpellTierLabel()` | `src/utils/spell/spellLabels.ts` | Localized display names for a spell school and a spell tier (`Cantrip`, `Tier 3`), falling back to the raw school id and the bare tier number when `CONFIG.NIMBLE` carries no label. Two older variants survive on purpose — `compendiumSpellsFilter.ts` title-cases an unknown school and `SpellCard.svelte.ts` localizes its fallback — because converging them would change what those screens render |
| `knowsSpellSchool()` | `src/utils/spell/knowsSpellSchool.ts` | Whether an actor holds any spell of a given school, at any tier. Drives the spell-scroll Arcana exemption |
| `createScrollFromSpell()`, `getSpellScrollData()` | `src/utils/spell/createScrollFromSpell.ts` | Inscribe a spell onto a small-sized consumable scroll object, and read the scroll flag back off an item |
| `getSpellScrollTemplateTier()` | `src/utils/spell/getSpellScrollTemplateTier.ts` | Tier of a dropped generic spell scroll pack blank (`Spell Scroll, Cantrip`, `Spell Scroll, Tier 1` … `Tier 9`), or `null` when the item is not one. Matches on the bare document id — identical across the `nimble` and `nimble-dev` builds — rather than a flag, `system.identifier`, or a Babele-translated name |
| `effectMomentNumbers()` | `src/utils/spell/effectMomentNumbers.ts` | The Apply Effect steps of an item whose effect has a turn count or a time in its Lasts Until, each with the moments that `raisableNumber()` can raise. The scaling editor and the upcast dialog read it; `effectRuleNumbers()` (same folder) is the same list for the rule numbers of Raise Effect Rule |
| `deliveryOfAttack()`, `deliveryOfCard()`, `matchesAttackDelivery()`, `ATTACK_DELIVERY_FILTERS` | `src/utils/damage/attackDelivery.ts` | Map an activation (its `attackType` and area), the attacking actor and the item to a melee/ranged delivery, and test a rule's `melee`/`ranged`/`any` filter against it. Every melee or ranged filter reads `deliveryOfAttack`, or `deliveryOfCard` for a chat card. A monster attack with no attack type is melee (Reach 1, GM 979), except an area attack. It is a monster attack when the item is a `monsterFeature`, whoever uses it, or when a monster uses any item. Other hero activations with no attack type have no delivery, so only `any` matches them |
| `rollAmount()` | `src/utils/rolls/rollAmount.ts` | Roll a formula for an amount such as damage: the total rounded down, never below 0, and the roll; 0 and a warning when it does not roll. `show` throws the dice |
| `canHideRoll()` | `src/utils/rolls/canHideRoll.ts` | A GM can hide the roll of a creature that is not a hero. The item use and both use windows ask it |
| `sideTokenOf()`, `attackerTokenOf()`, `isEnemyAttacker()` | `src/utils/actor/isEnemyAttacker.ts` | The token that shows an actor's side (its own, else its first active token), the token an attacker attacked from (the card speaker's, else its side token), and whether an attacker is an enemy of a holder |
| `MONSTER_ACTOR_TYPES`, `isMonsterActorType()` | `src/documents/actor/monsterActorTypes.ts` | The actor types that share the monster sheet |
| `SKILL_KEYS`, `defaultSkillAbilities` | `src/config/skillAbilities.ts` | The skill keys in alphabetical order, and the ability each skill uses by default |
| `cardMisses()` | `src/utils/damage/cardMisses.ts` | The misses of a card: each attacker that missed (each member of a minion group card), against each target, with the attacker's token. An area and a crit never miss |
| `cardAttackers()` | `src/utils/damage/cardAttackers.ts` | The creatures that made a card's attack, each with its token and delivery: the speaker, or each member of a minion group card (a missed one too) with the delivery of its own action |
| `resolveDamageForActor()`, `packetsFor()` | `src/utils/damage/resolveDamage.ts` | The damage that packets deal to one creature after its armor, immunity, resistance, flat and banked reductions, a Defend and a first-attack halve, with a breakdown for each packet. `packetsFor()` gives the packets that reach one target |
| `CardDamage.plan()`, `breakdown()`, `preview()`, `canApply()`, `canApplyAll()`, `userDamage()`, `latchedMiss()` | `src/documents/chatMessage/cardDamage.ts` | What a card's damage does to a target, as `message.cardDamage`: the card's packets, each target's damage after its defenses, its Defend and the card's area maximize, and whether Apply is live. The Targets row, the Defend window and Apply read the same numbers |
| `CardDamageBack.afterAttack()`, `afterMiss()`, `beforeDamage()`, `afterDamage()` | `src/documents/chatMessage/cardDamageBack.ts` | The Damage Back lines of an attack card (rule Attacker Takes, `damageBack`): one record for each holder, rule and attacker, with its damage and attacker effect, keyed so a second read of the card adds none. `beforeDamage` reads the temp HP rules before the hit, so the hit that takes the temp HP to 0 still counts. `answerAttackCard` and `answerAttackOfEffect` (`src/hooks/damageBackOnAttack.ts`) call `afterAttack` on the active GM. `registerAttackMissHooks` (`src/hooks/attackMiss.ts`) calls `afterMiss` when an attack misses the first target, and `dropMissed` when a reroll turns that miss into a hit. `missReportedFor` tells whether the card reported its miss for a creature |
| `ANSWERS_CARD_FLAG`, `answersCardId` | `src/hooks/damageBackOnAttack.ts` | A use that answers an attack card (a reaction cast from the Defend window) passes `answersCardId` to `activateItem`; its card keeps the flag, and an effect that card applies covers that attack |
| `substituteSpendFormula()` | `src/utils/dicePool/substituteSpendFormula.ts` | Resolve the `@n` / `@sum` placeholders in a dice-consumer effect formula against the dice a player picked |
| `spendDicePool()` | `src/utils/dicePool/spendDicePool.ts` | Use the picked dice of a rolled pool for one dice consumer: raise them in place for a `maximize` consumer; put the item's effect on each target for a `giveEffect` consumer (with no target, or no target that takes it, nothing is spent); else remove them, roll the effect formula, bank a `damageReduction` total and post the roll. The old sheet panel and the new sheets both call it |
| `BUILT_IN_HEROIC_ACTIONS`, `BUILT_IN_HEROIC_REACTIONS` | `src/utils/incomingReactions/heroicActions.ts` | The built-in heroic actions and reactions (Unarmed Strike included), with the `actionId` that `HeroicAction` drag data and hotbar macros carry, the icon, the label and description keys, and for a reaction its combatant reaction key |
| `exportCharacterToJson()` | `src/utils/documents/exportCharacterToJson.ts` | Download a character with its embedded documents as JSON, named `fvtt-<system>-<character>-<classes>`. Both character sheets call it |
| `openPdfExportDialog()` | `src/view/dialogs/openPdfExportDialog.ts` | Open the PDF export window of a character, one window for each character. Both character sheets call it |
| `routeItemDrop()` | `src/documents/actor/routeItemDrop.ts` | The item drop route of the actor sheets: drop hook, owner check, sort or create, and for a character subclass validation, the spell scroll dialog and container storage. Returns an outcome (`refused`, `sort`, `created`, `stacked`); the sheet does the sort and its own tab and flash feedback |
| `foldBonusIntoPrimaryDamage()`, `findPrimaryDamageNode()`, `replaceDamageRollInRollsSource()`, `removeFlavoredBonusesFromRoll()` | `src/utils/damage/foldBonusIntoPrimaryDamage.ts` | Add a flat bonus to an activation card's primary damage roll, locate that roll's node, keep the message `rolls` source in step with a patched damage roll, and take folded bonuses back off a serialized roll |
| `rerollOneDie()`, `changeOneDie()`, `pickableDice()`, `primaryDieRef()` | `src/dice/oneDieReroll.ts` | Reroll one die of an evaluated roll (keep, explode, crit and miss worked out again), change one die to a fixed face (clamped from 1 to the max, the keep not run again, explosion dice cut or rolled, a set value is the final face unless the change `addsBonus`), list the dice a player can pick, and find the kept Primary Die or check d20 |
| `critFaceOf()` | `src/dice/critFace.ts` | The lowest kept face of a die that is a crit, from a crit threshold, a crit range and a Forced Crit. Read it, never compare a face to `faces` for a crit. |
| `dieRoleOf()`, `isCritD20Result()` | `src/dice/critDiceLines.ts` | The marks a crit leaves on the dice of a roll: the role of a term a crit added, and the d20 crit die result. Read them, never cast `options.dieRole` or `result.faces` |
| `attackOutcomeTags()`, `cardPrimaryRoll()`, `conditionRollModeTags()`, `ATTACK_OUTCOME_TAG_ICONS` | `src/view/chat/components/attackOutcomeTags.ts` | The tags at the roll that tell why an attack result is not what the die face shows, the tags of the conditions that changed a stored roll's roll mode, and the one icon for each tag kind |
| `damageRollDetails()`, `primaryDieLine()`, `flavoredParts()` | `src/view/chat/components/damageRollDetails.ts` | The small lines under a damage box: the Primary Die line with each bonus and its source, a line per part a feature added (`options.damageParts` and flavored terms), and "From `<feature>`" for a box a feature made |
| `displayFormula()` | `src/utils/rolls/displayFormula.ts` | A roll formula as a player reads it: roll data put in, dice counts and arithmetic worked out, `X*N` as "X × N", no `[flavor]` labels. Use it wherever a formula shows |
| `soleTarget()` | `src/utils/tokens/` | The one token of a target list, or null with 0 or 2 or more. |
| `critFor()`, `makeRollCrit()` | `src/utils/reroll/rerollDieChoice.ts`, `src/dice/oneDieReroll.ts` | The roll target and the copy of a roll for Make It a Crit. |
| `collectAttackOutcome()` | `src/utils/damage/collectAttackOutcome.ts` | The roll options the Attack Outcome rules and the Incapacitated group give one attack. |
| `incapacitatedConditionOf()` | `src/utils/damage/incapacitatedTarget.ts` | The condition that puts a creature in the Incapacitated group, or null. |
| `attackTags()` | `src/utils/damage/attackTags.ts` | The `attack:damageType:<type>` tags of an attack, for a rule's predicate. |
| `rerollDieInTerm()`, `changeDieInTerm()` | `src/dice/rerollDieInTerm.ts` | The term-level work under the one-die functions: give one die of an evaluated dice term a new result or a fixed face in place, and explode a kept die at its max in the term's style |
| `rerollableFor()`, `changeableFor()`, `diceToPick()`, `diceForRule()` | `src/utils/reroll/rerollDieChoice.ts` | Turn a card's reroll target into a reroll of the whole roll, the Primary Die or a picked die, or into a change of one die; list the dice to pick on a card, all of them or only the Primary Die for a rule |
| `chainAutomaticRerolls()` | `src/utils/reroll/automaticRerolls.ts` | The one loop for automatic Rerolls: at attack roll time, at check roll time and on the card. The caller says where its roll is and how a new roll is put in place; the chain owns the Modify Reroll changes, the grants and the failure rule (a failed Reroll is logged and ends the chain, the ones before it stay) |
| `RollUseRule` | `src/models/rules/_rollUseRule.ts` | The shared part of every rule a creature uses on a roll after it is made (`reroll`, `changeDie`, `makeCrit`, `changeResult`): the roll, when, cost and note fields in four schema parts, their form groups and tooltip types, the cost (`rollUseCost`), the gate (`offersUseOn()`) and the card note (`cardHintFor()`). A new rule of this kind extends it |
| `resultTotal()`, `resultChangesOf()`, `standingResultChanges()`, `NATURAL_20`, `LOW_RESULT` | `src/utils/rolls/resultChanges.ts` | The total a check card shows: the roll with its Change a Result clicks on it, in order. Never read `rolls[0].total` for a check card's total. `standingResultChanges()` gives the clicks no new roll has taken off. `LOW_RESULT` is the highest total that can count as a natural 20 |
| `pendingKeepOf()`, `noDamageTargetsOf()`, `resultRemovalRefusal()`, `owesCritTriggers()` | `src/utils/rolls/cardRollState.ts` | Facts about the roll of a chat card, read from its system data: the Keep a Result that waits, the targets a no-damage change covers, why a Change a Result line cannot be removed now (the GM executor and the Remove button both read it), and whether the discarded crit triggers still have to fire. Never read these fields of a card by hand |
| `checkResult()`, `resultOfCheckRoll()`, `checkResultOfCard()` | `src/utils/rolls/checkResult.ts` | The result of a check, a check roll with its changes, or a card's first roll: failed, succeeded, or null when nothing settles it. Use it for each reading of Failed or Succeeded |
| `resolveSaveNodeDC()` | `src/utils/rolls/saveNodeDC.ts` | The DC of a save node for the creature that used the item, or null. An empty field gives a hero with a key stat the hero DC |
| `fixSaveDCs()` | `src/utils/rolls/saveNodeDC.ts` | Write the number into each save node of an activation tree (nested steps too) whose DC the user can work out. The manager calls it on every use, so a card keeps the DC of the use (decision 128) |
| `initiativeCardData()`, `startingActionsOfCard()`, `startingActionsAfterUse()` | `src/utils/rolls/initiativeCard.ts` | What a roll message needs to be an Initiative card, and the starting actions the card says from its roll and changes, now and after one more use |
| `followInitiativeCard()` | `src/utils/combat/followInitiativeCard.ts` | Writes a change of an Initiative card to the card's own combatant, on the GM's client. A combatant that does not hold the card's total now stays as it is |
| `getInitiativeStartingActions()` | `src/utils/combat/initiativeStartingActions.ts` | The actions a hero starts combat with from an Initiative total and the kept d20. On a card, use `startingActionsOfCard()` in `src/utils/rolls/initiativeCard.ts`, which reads the card's changes. |
| `ruleOtherCreatureMatches()` | `src/models/rules/_otherCreatureMatches.ts` | The one test for a rule's "only when the other creature is" predicate, with the rule's actor as the owner: the other creature's `target:*` tags with the owner's marks on it, plus the owner's tags and the parent item's own tags (none for an effect) without their `target:*` tags. Empty passes; a set predicate fails with no other creature |
| `endMarkOfRemovedMarker()`, `registerMarkLifecycleHooks()` | `src/utils/actor/markLifecycle.ts` | End a `markTarget` mark when its marker effect is deleted from the marked creature, by hand or by its Lasts Until (active GM only) |
| `itemEffectOf()` | `src/utils/actor/itemEffectOf.ts` | The item's own effect with an id, when it is not applied to the actor that has the item (`transfer: false`); else null. Read the item effect that a rule field names through it |
| `noteActivity()`, `effectsInactiveAt()` | `src/utils/lastsUntil/inactiveRound.ts` | The `inactiveRound` moment. Note an attack, or a use of the origin item, on the holder's effects (resolves when every write is done), and find the effects of the creatures of a turn that had no activity in that round. A round that went back is not inactive |
| `fireAttackEvents()`, `fireItemUseEvents()` | `src/utils/lastsUntil/lastsUntilEvents.ts` | The Lasts Until events of an attack that is not an item use, and of an item use: note the activity, then end what `attack`, `nextRoll`, `castSpell`, `nextSpell` and `useAgain` end. Resolves when the activity is saved: await it before the turn moves on |
| `hasEscape()`, `escapeRollsOf()` | `src/utils/lastsUntil/escapeEffect.ts` | Whether an effect has an Escape (a DC, or No DC on; a blank DC with No DC off is none), and the saves and skill checks it allows. A creature with no skills gets the save of each skill's stat |
| `escapeRollNote()`, `escapeRulingEvent()`, `escapeOnEnd()` | `src/utils/lastsUntil/escapeFollow.ts` | The note of an Escape's roll card, and the no-DC line (waiting for the table, or failed). The active GM follows the roll card's result (`followEscape`); **Escapes** ends through `endEscape`, which a player's client asks of the active GM. An end by an Escape deals the effect's Damage on Escape. With Feature Effects off, a pass gives the roll card a waiting line, and End escapes through `escapeOnEnd()`, which ends nothing when a reroll took the line back |
| `emptyPoolEvents()`, `emptyPoolFromLine()`, `canEmptyPool()`, `END_LINES_OPTION` | `src/utils/dicePool/emptyPoolLine.ts` | Feature Effects off: an effect with Empty pools at end that ends does not empty its pools. Each pool that holds dice gets a waiting line with a button, on the card of the end (`endEffects()` passes `END_LINES_OPTION` to its delete), else on a card of its own |
| `showCritDiceSaveLine()`, `settleCritDiceLine()`, `canSettleCritDiceLine()`, `registerCritDiceSaveLineQuery()` | `src/utils/rolls/critDiceSaveLine.ts` | Feature Effects off: after the save of a crit dice rule, the save card gets a waiting line (on a fail set the dice to their max, on a pass give the use back). A reroll that changes the result changes the line. A click does what `settleCritDiceSave()` does when on |
| `settleCritDiceSave()`, `critDiceSaveState()`, `CritDiceSaveLink` | `src/utils/rolls/critDiceSaveSettle.ts` | The attack card and the use follow the result of a crit dice save: a fail sets the dice to their max, a pass gives the use back, and a result that goes away undoes both. `critDiceSaveState()` reads what the save did so far |
| `raiseMoments()`, `raisableNumber()` | `src/utils/lastsUntil/raiseMoments.ts` | The number of a moment that an upcast can raise (the count of a "2nd next turn", or a time; null for others), and the moments with each `MomentRaise` added at its index. The card row, the copy an Apply Effect step applies, and the scaling editor's Moment list read it |
| `addCardEvents()`, `replaceCardEvent()`, `addMomentEvents()`, `momentEventIds()`, `cardHoldingEvent()`, `cardEventsOf()`, `cardEventText()`, `cardEventParts()`, `canHost()`, `splitByReaders()`, `postUnreadLines()`, `pendingCardLines()`, `gmReaders()`, `actingUsers()`, `lineCreatures()`, `readByAll()`, `registerCardEventsQuery()` | `src/utils/chat/cardEvents.ts` | The Events strip at the bottom of a card. Add lines to the card that caused them (the active GM writes every line, so two writes never race), or to a card for a moment with no host card; replace or remove one line (`replaceCardEvent`; with `ifState`, only while its action is in that state, so of two marks at once one wins); find the card that holds a line that moved, by its id or a test of the id (`cardHoldingEvent`); read a card's lines in order, as text (`cardEventText`) or as pieces with the document names as links (`cardEventParts`). A line that asks a player to act goes only on a card that player reads, else on a card of its own for them and the GMs. `pendingCardLines()` holds lines made before their card exists |
| `dealTurnDamage()` | `src/utils/damage/turnDamage.ts` | On the active GM, after the Lasts Until ends of a turn moment: each Damage Each Turn rule that reaches the creature (its own, and `nearby` rules of creatures within Reach on its scene) rolls and deals, with one line each on the moment card. A line id already on that card (`momentEventIds()`) is not dealt again. Feature Effects off: a waiting line |
| `dealTurnDamageTo()`, `turnDamageEvent()`, `takeTurnDamage()`, `undoTurnDamage()`, `canActOnTurnDamage()` | `src/utils/damage/turnDamageLine.ts` | Damage that is not an attack (temp HP first, then HP) and Wounds, with the "takes damage" moment and Charged on lightning; the line for it; the Take Damage button of a waiting line; and Undo, which gives back the HP, temp HP and Wounds it took. Undo updates with `undoDamageOption()` (`src/utils/actor/actorHpChangePaths.ts`), which `hpGained()` reads as no healing, so "until healed" and heal triggers do not fire |
| `escapeDamageRulesOf()`, `dealEscapeDamage()`, `takeBackEscapeDamage()` | `src/utils/damage/escapeDamage.ts` | The Damage on Escape rules of an effect, read before it ends; their damage on the roll card of the escape: the waiting lines (`turnDamageEvent()`) are written first, then each is dealt through `dealTurnDamageLine()` on the card that holds it (Feature Effects off: the lines wait); and, when a reroll undoes the escape, the damage given back and its lines taken off, also on a card they moved to (`cardHoldingEvent()`) |
| `openActivationEvents()`, `activationEventsOf()`, `ActivationEvents`, `cardEventId()` | `src/utils/chat/activationEvents.ts` | The lines of one item use, from before its card exists: they go in the card's create data, so no other card is posted. Open them when the use starts; a rule that reacts to the use adds its line through `activationEventsOf(actor)` |
| `saveRequestEvents()`, `requestSaves()`, `asksSave()`, `canRollRequest()`, `rollRequestedSave()`, `requestedSaveNote()`, `followSaveRequest()`, `releaseSaveRequest()`, `registerSaveRequestHooks()` | `src/utils/saveRequest/saveRequests.ts` | A save that a Save on an Event rule asks for. The event puts a line on the card that caused it; Roll makes a normal save card that names the effect, so reroll rules and reactions act on it. On the active GM the line follows that card: a fail ends the effect, a pass keeps it, and deleting the save card opens the line again |
| `tempHpChoiceEvent()`, `canChooseTempHp()`, `chooseTempHp()` | `src/utils/actor/tempHpChoice.ts` | The line that asks the owner which temp HP to keep when a new amount is not more (Core 305: temp HP do not add up). The owner or a GM chooses; a new amount from an effect is that effect's to take back when it ends |
| `giveTempHp()`, `tempGrantOptions()`, `clearTempHpLinks()`, `followTempHpChange()` | `src/utils/actor/effectTempHp.ts` | An effect's temp HP link (`system.tempHp`) holds only while the temp HP are that grant's. Write temp HP that a grant gives with `giveTempHp(holder, amount, effectId)`, which names the grant in the update options. The active GM's `updateActor` hook runs `followTempHpChange`: a named grant keeps only its own link, and temp HP at 0 or raised with no grant named end every link. It gives the ids of the ended links, and the hook fires the `tempHpGone` moment for each |
| `stackFieldsOf()`, `stacksOf()`, `stackingCopyOf()`, `stackUp()`, `takeBackStack()`, `STACKED_OPTION` | `src/utils/actor/effectStacks.ts` | Stacks of an effect (`system.stacks`). `stackFieldsOf` gives the fields with the defaults of an older effect; `stacksOf` gives them only when Stacks is on. `stackingCopyOf` finds the effect a new application stacks on: Stacks on for both, the same name and the same conditions, from any source. `stackUp` adds one stack, and takes the new timing when the new application lasts longer; its update option `STACKED_OPTION` makes the active GM fire the `gain` and `applyEffect` moments. Apply through `applyEffectToActor`, which runs the applications on one creature one at a time and gives the "At N stacks" effect. `takeBackStack` takes back one application: one stack off, or the effect off at its last stack |
| `stackGainEvent()`, `actOnStackGain()`, `canActOnStackGain()` | `src/utils/actor/stackGainLine.ts` | The Events line of an "At N stacks" count: what the holder gained, with Undo, or with Feature Effects off the count and an Apply button. A click puts a waiting effect on or takes a gained one off |
| `saveFromCardOptions()`, `askedByOf()` | `src/utils/rolls/saveFromCard.ts` | The roll options of a save from a card's save step: the `askedBy` card flag (the card and the step) and the roll tags `save:from` and `save:from:<item>`; and the step a save card answers. `followSaverSteps` (`src/hooks/saverStepsOnSave.ts`) reads it on the active GM to put on, or take back, the steps for each creature that fails or saves |
| `scanRerollAllies()`, `alliesOnCard()`, `rollerTokenOf()`, `countsAsAlly()` | `src/utils/reroll/rerollAllies.ts` | Find the creatures with an ally reroll on the roller's scene when a roll is made, with their ally state and spaces; read the allies a posted card already has. `countsAsAlly()` is the ally test the roll window also uses for the ticks of allies |
| `hpGained()`, `woundsGained()` | `src/utils/actor/actorHpChangePaths.ts` | What an actor update added, from the `_preUpdate` snapshot in `options.nimble`. HP that only follows a higher max HP is not a gain |
| `usedThisTurn()`, `markTurnUse()`, `clearTurnUse()`, `spellSchoolTurnKey()` | `src/utils/combat/perTurnUse.ts` | A 1/turn use of a rule, on a flag of the actor. `spellSchoolTurnKey()` is the record that the actor cast a spell of a school this turn. |
| `currentRoundId()` | `src/utils/combat/perTurnUse.ts` | `<combat id>:<round>` of the started combat, or null outside combat. |
| `heldChangesForAttack()`, `createHeldChange()`, `spendHeldChanges()`, `mustAttackOtherChange()`, `heldVulnerabilityTo()`, `spendHeldIgnoreDisadvantage()`, `heldChangeKey()` | `src/utils/heldChange/heldChange.ts` | Held Changes: what waits on a creature for a later roll, and its end. Nothing is held outside combat. `heldChangeKey()` is the key of one change (holder, effect, rule), as a roll window ticks it. `spendHeldChanges()` gives the step that puts the removed effects back, with their ids. |
| `heldChosenOf()`, `keptAmountOfRoll()` | `src/utils/heldChange/heldChoice.ts` | Feature Effects off: the Held Changes the player ticked in the roll window (`heldChosenOf()`, null when on, so every change applies; a roll with no window ticks none). `keptAmountOfRoll()` gives the kept amount a roll uses and the one it ends: when off, only a ticked one applies or ends |
| `attackHeldPlanOf()` | `src/utils/heldChange/attackHeldPlan.ts` | The Held Changes plan of one attack: the Primary Die changes and their card lines, the change that ignores disadvantage, the kept amount and who the attack must be against. `applyToRoll()` puts them on the roll options; `spend()` removes what the attack used. Every attack path (item, Unarmed Strike, minion group) asks it once. |
| `recoveryDomainOf()`, `spentPoolIdsOf()`, `giveUnarmedHitRecovery()`, `giveMarkedDeathRecovery()` | `src/utils/chargePool/itemUseRecovery.ts` | What a recovery predicate reads of an attack, and the recoveries that have no item use of their own. |
| `attackOutcomeChargesToSpend()` | `src/utils/damage/collectAttackOutcome.ts` | The charges an attack spends for an Attack Outcome rule, from the roll that stands. |
| `damageMultiplierOf()` | `src/utils/damage/damageMultiplier.ts` | The tick a damage multiplier rule offers in the roll window of an item. |
| `collectCritDice()` | `src/utils/damage/collectCritDice.ts` | The Crit Dice rules that add dice to a crit of an attack. |
| `collectOfferBonuses()` | `src/utils/damage/collectOfferBonuses.ts` | What a hero's rules add to an attack from the row of an item. |
| `collectPrimaryDieBonuses()` | `src/utils/damage/collectPrimaryDieBonuses.ts` | The Primary Die Bonus rules of an attacker that add to one attack, each with its card line. |
| `attackRollModeOf()`, `rollModeWith()` | `src/utils/rolls/attackRollMode.ts` | What the attacker's Attack Roll Mode rules do to one attack, and the roll mode an attack starts at with it. |
| `attackOriginOf()`, `isMadeThrough()`, `originIdentifierOfRoll()`, `originIdentifierOfCard()` | `src/utils/damage/attackOrigin.ts` | The origin of an attack: the item it is made with, and the feature it is made through. `isMadeThrough()` tells whether an origin is in the scope of a rule's "Only attacks made through" field; a blank scope takes every attack. The origin identifier that a roll or a card recorded. |
| `weaponOptionsFor()`, `groupWeapons()`, `meleeWeaponReachOf()`, `attackDistanceWith()`, `halfRangeOf()`, `halfRangeText()`, `WEAPON_ATTACKS` | `src/utils/damage/weaponAttack.ts` | An ability that attacks with a weapon. The weapons it can use (the equipped ones, then the Unarmed Strike, then the rest), as the groups "Equipped" and "Not equipped". The largest Reach of the equipped melee weapons. The distance and the card text of a half range attack. |
| `UNARMED_STRIKE` | `src/utils/damage/unarmedStrikeId.ts` | The hero's Unarmed Strike in place of a weapon uuid: a weapon choice, a card, and the Unusable check. It is not an item. |
| `canAttackWith()`, `getStrengthNotice()` | `src/utils/weaponAttackLegality.ts` | Whether a weapon can be attacked with (a weapon must be equipped), and the warning text for an equipped weapon whose Strength requirement the character does not meet. The requirement is reported, never enforced |
| `attackItemUuids()`, `isAttackWith()` | `src/utils/damage/attackItems.ts` | The items an attack is made with, and whether an item is the activated item or its weapon. |
| `evenDiceShares()` | `src/utils/damage/evenDiceShares.ts` | The dice of an attack spread over its targets in order. The first targets take what does not divide evenly. |
| `divideDice()` | `src/utils/damage/divideDice.ts` | Divide the dice of an attack's first damage roll among the targets, before the roll. The first target with dice also takes the flat damage. Damage marked to divide with the dice divides the same way. |
| `firstDiceOf()`, `withDiceCountsWorkedOut()`, `throwsNoDice()` | `src/utils/damage/firstDiceOf.ts` | The first dice of a formula, with the count worked out from the roll data. The formula with each count in parentheses before a `d` written as a number. Whether a formula throws no dice at all (every count is 0, and nothing else is added). |
| `cardRicochet()` | `src/utils/damage/cardRicochet.ts` | The ricochet that the attacker's rules give a hit with the weapon of the card, or null. |
| `giveEnemyKillRecovery()`, `withKillSettled()` | `src/utils/chargePool/killRecovery.ts` | The Kill an Enemy and Crit or Kill an Enemy refills: once for each card that kills an enemy (a Friendly token against a Hostile one), recorded in the card flag `chargeKillRecovery`; after a kill, a reroll does not move Crit or Kill |
| `spendsPoolAgain()` | `src/utils/chargePool/attackPoolSpends.ts` | Whether an entry would spend a second time on one attack, from a charge pool that the attack already spent from. |
| `collectInterposeOffers()`, `spendLineCharges()` | `src/utils/combat/grantedActionOffers.ts` | The granted attack lines that an actor's own rules give them when they Interpose. The 1 charge that each rule with a charge pool spends for the lines it put on a card. |
| `opportunityAttackLines()` | `src/utils/combat/opportunityAttackLines.ts` | The lines that the attacker's allies in the combat get on the card of the attacker's opportunity attack. |
| `strikeUnarmed()` | `src/utils/heroicActions/unarmedStrike.ts` | Roll an Unarmed Strike, then spend 1 action by the same rule as `activateItem`. |
| `cannotUseReason()`, `refuseIfCannotUse()` | `src/utils/heroicActions/cannotUse.ts` | Why a Cannot Use rule stops one of the four reactions (Defend, Interpose, Opportunity Attack, Help), with the item or effect name; or warn with it and refuse. Reads a document through `reactive`. |
| `useTargetChanges()` | `src/view/chat/utils/useTargetChanges.svelte.ts` | A number that goes up each time the user targets or untargets a token. Read it where a value depends on `game.user.targets`, so the value updates on a retarget. |
| `dualWieldOfferFor()`, `dualWieldEntry()`, `keepChoiceOfWeapon()` | `src/utils/damage/dualWield.ts` | The dual wield tick and the two weapons of its roll. |
| `rollInitiativeMana()`, `giveInitiativeMana()`, `endInitiativeMana()` | `src/utils/combat/initiativeManaRoll.ts` | The Initiative Mana dice on an Initiative card, and the mana they give. |
| `rollInitiativeHitDice()`, `giveInitiativeHitDiceOnCard()`, `followInitiativeHitDice()` | `src/utils/combat/initiativeHitDice.ts` | The Temporary Hit Dice on an Initiative card, one time for each combat, and how they follow a change of the card's starting actions. |
| `invokeChaos()`, `canInvokeChaos()`, `whisperChaosRollsToGm()` | `src/utils/chaos/invokeChaos.ts` | A Chaos Table roll and its card. |
| `actorRules()`, `rulesOfType()`, `ruleLabel()`, `ruleSource()`, `ruleKey()`, `runningRuleParent()`, `runningRule()` | `src/utils/actor/actorRules.ts` | The rules of an actor as an array, empty when it has none to read. `rulesOfType(actor, type)` gives the rules of one type, typed as that rule's class (`RuleOf<type>` in `types/ruleTypes.d.ts`). A rule's label, or its parent document's name; `ruleSource()` is the same name as a `DocLink` with the uuid of the rule's item or effect, so a card can link it. The key `<parent uuid>:<rule id>` of a rule. `runningRuleParent(uuid)` finds the item or effect that holds rules from its uuid, null for an effect that does not change its actor now and for an item that is Unusable now; `runningRule(parentUuid, ruleId)` finds a rule there that is not disabled. Use them to find a rule again from a card or a flag |
| `maxDamageOffers()`, `maxDamageRuleOf()` | `src/utils/damage/maxDamageOffers.ts` | The Max Damage ticks of a roll window, and the rule a tick stands for. |
| `appendTypedBonusDamage()` | `src/utils/damage/appendTypedBonusDamage.ts` | Add a differently-typed bonus to an activation card as its own damage packet, beside the damage it derives from |
| `buildDeferredDamagePatch()`, `findRollableDeferredDamageNode()` | `src/utils/damage/buildDeferredDamagePatch.ts` | Attach an on-demand damage roll to a `deferredRoll` damage node, keeping the patched activation tree and the message `rolls` source in step, and resolve which node a Roll Damage click may still roll. Both return null for a node that is missing, was never deferred, or already carries a roll — which is what refuses a second click |
| `collectPoolSpendCardOffers()` | `src/utils/incomingReactions/poolSpendCardOffers.ts` | Build the attacker-side spend offers a `diceConsumer` with `cardOffer` extends to its own attack cards |
| `arraysAreEqual()` | `src/utils/arraysAreEqual.ts` | Compare two arrays for equality |
| `sortDocumentsByName()` | `src/utils/documents/sortDocumentsByName.ts` | Sort Foundry documents alphabetically |
| `isValidDiceModifier()` | `src/utils/rolls/isValidDiceModifier.ts` | Validate dice modifier strings |
| `combatManaRules` | `src/utils/actor/combatManaRules.ts` | Combat mana calculation and rules |
| `itemSourceRules` | `src/utils/documents/itemSourceRules.ts` | Resolve compendium source IDs and rules for embedded items |
| `ChargePoolRuleConfig` | `src/utils/chargePool/chargePoolRuleConfig.ts` | Shared charge-system constants (scopes, triggers, flags) |
| `ChargePoolService` | `src/utils/chargePool/chargePoolConsume.ts`, `chargePoolRecover.ts`, `chargePoolPreview.ts`, `chargePoolSync.ts` | Charge pool sync, consumption, and recovery operations |
| `hitDiceBySize()`, `hitDiceOfCharacter()`, `incrementDieSize()` | `src/utils/actor/hitDiceBySize.ts` | The Hit Dice of each die size (current, total, temporary) from class levels, bonus dice, rule bonuses and the size bonus. Temporary dice can take current above total. Use it for every Hit Dice view or calculation |
| `spendHitDice()`, `setHitDiceCurrent()`, `adjustTemporaryHitDice()`, `permanentHitDice()`, `hitDiceUpdate()`, `endTemporaryHitDiceUpdates()` | `src/utils/actor/temporaryHitDice.ts` | Every write of one Hit Dice size: a spend uses temporary dice first, a typed value up adds permanent dice, a grant adds temporary dice. `hitDiceUpdate()` is the actor update of one size |
| `healWithHitDice()` | `src/utils/actor/healWithHitDice.ts` | The one heal for spent Hit Dice (Field Rest and the sheet's Roll button): spends the dice, temporary dice first, then changes the HP once with the sum of the rolls. Use it for every heal that spends Hit Dice |
| `manaRecovery` | `src/utils/actor/manaRecovery.ts` | Mana recovery calculations |
| `prelocalize()` | `src/utils/prelocalize.ts` | Pre-localize configuration objects |
| `getChoicesFromCompendium()` | `src/utils/documents/getChoicesFromCompendium.ts` | Fetch selectable options from compendiums |
| `isLevelUpOptionApplicable()` | `src/utils/optionSwap/isLevelUpOptionApplicable.ts` | Whether a feature's level-up option applies at a given level (empty `applyAtLevels` ⇒ every level) |
| `collectOptionPoolRequirements()`, `buildOptionPoolKey()` | `src/utils/optionSwap/collectOptionPoolRequirements.ts` | What each level from 1 to N asks a class to pick from an option pool (a set of feature groups, distinct from a charge pool), replaying the class feature index; a level offering a choice between alternatives is folded into one requirement drawing from every alternative. With a `SubclassScope`, the subclass features' level-up options add their picks too. `buildOptionPoolKey` is the order-independent identity of a pool's groups |
| `collectOptionPoolCandidates()` | `src/utils/optionSwap/collectOptionPoolCandidates.ts` | Every feature in the index belonging to a set of groups, across all levels, deduplicated by uuid |
| `collectOptionPoolEntitlement()` | `src/utils/optionSwap/collectOptionPoolEntitlement.ts` | What a class grants from each option pool at a level, independent of the sheet: pools merged where they share a group, the granted count, one slot per level with the groups that level named, every candidate, and the members marked repeatable from the granting rule's `allowDuplicate` |
| `collectHeldPicks()` | `src/utils/optionSwap/collectHeldPicks.ts` | The picks a character holds per pool and member: feature items whose source is a pool member, namespaces folded, copies counted. The history is read only to order copies, tracked first |
| `collectSwappableOptions()` | `src/utils/optionSwap/collectSwappableOptions.ts` | The option pools a character may re-pick from on a rest: the entitlement plus what the sheet holds of each member, dropping only a pool with a single candidate |
| `resolveOptionSwapOffer()` | `src/utils/optionSwap/resolveOptionSwapOffer.ts` | Read a character's `optionSwap` and `skillPointMove` rules for a rest trigger into one offer: the groups covered (`null` for all), skill points to move, and one record per offering feature with its uuid, image, the groups it covers, and the points it moves |
| `planOptionSwap()`, `isSelectionApplicable()` | `src/utils/optionSwap/planOptionSwap.ts` | Turn a selection per pool (a multiset of member uuids) into item ids to delete and uuids to grant as a count difference per member, releasing from the front of each held list; a selection is applied as a trade at the held count or as a fill up to the granted count, and a grant inherits the history entry of the pick it replaces or `-1` when none names it |
| `summarizeOptionSwap()` | `src/utils/optionSwap/summarizeOptionSwap.ts` | Describe a set of swaps and skill point moves by name for the rest chat card, naming an option that moved more than once with its count |
| `countBy()` | `src/utils/countBy.ts` | How many times each value appears in a list, as a map in order of first appearance |
| `formatGroupName()` | `src/utils/formatGroupName.ts` | Title a kebab-case group key (`thrill-of-the-hunt` ⇒ `Thrill Of The Hunt`) |
| `stripHtml()` | `src/utils/stripHtml.ts` | Drop HTML tags from a string |
| `COIN_DENOMINATIONS`, `isCoinDenomination()` | `src/utils/coins.ts` | The gp, sp, and cp denominations, and the language key for each abbreviation |
| `getItemSource()` | `src/utils/documents/getItemSource.ts` | Whether a document lives in a compendium pack or the world, from its UUID |
| `cardSchemaHas()` | `src/utils/documents/cardSchemaHas.ts` | Whether the data model of a chat card type has a field, such as `incomingReactions` or `movementOffers`. Check it before a write of that field: Foundry drops a key the schema does not declare |
| `identifierOf()` | `src/utils/documents/itemIdentifier.ts` | The identifier of an item, from item data or a document: its own `identifier`, else `system.identifier`, else an empty string |
| `getSubclassChoices()` | `src/utils/classProgression/getSubclassChoices.ts` | Get available subclass options |
| `subclassFeatureGroup()` | `src/utils/classProgression/subclassFeatureGroup.ts` | The `system.group` of a subclass's features: the slug of the subclass name. The level-up dialog and the character's option pools read it |
| `companionOptions()` | `src/utils/summons/companionOptions.ts` | Match a companion to its granted features and the alternatives it adds to a choice pool. |
| `planSubclassOptions()` | `src/utils/classProgression/planSubclassOptions.ts` | Split a level's subclass features into the option picker and the auto-grant list, and name the owned features a chosen option `releases` (the earliest of a group). The level-up dialog reads it |
| `resolveItemActionCost()` | `src/utils/combat/resolveItemActionCost.ts` | Get an item's activation action cost (0 for non-action cost types; missing quantity defaults to 1) |
| `resolveMinionAttackActionCost()` | `src/utils/combat/resolveMinionAttackActionCost.ts` | Action cost for group-attack activations; a missing or `none` cost defaults to 1 (legacy pack convention), an explicit zero stays free |
| `formatActivationCostLabel()` | `src/utils/combat/formatActivationCostLabel.ts` | Render an activation cost as "1 Action", "2 Actions", "10 Minutes" or "Free"; returns `null` for the types that carry no quantity so the caller can label them |
| `spell/*` | `src/utils/spell/` | Spell-related utilities |
| `treeManipulation/*` | `src/utils/treeManipulation/` | Tree data structure utilities |
| `STEP_SHAPES`, `STEP_ACTIONS`, `STEP_EDITORS`, `STEP_CARDS` | `src/stepKinds/` | One registry for each part of a step kind of the On use tab. Read a step's part with `stepShapeOf()`, `stepActionsOf()`, `stepEditorComponent()` or `stepCardComponent()`, never a switch on `node.type`. A new table gets its reader from `stepKindLookup()`. See `docs/system/step-kinds.md` |
| `childListsOf()`, `addChild()` | `src/utils/treeManipulation/stepChildren.ts` | The child lists of a step, from the child slots of its kind |
| `spacesBetween()` | `src/utils/movement/spacesBetween.ts` | Footprint-aware minimum distance in spaces between two tokens through `grid.measurePath`, honouring the core Grid Diagonals setting; accepts position overrides |
| `reconcileMovementOffers()`, `findArmedMovementOffer()`, `settleMovementOffer()`, `movementOfferOutcome()` | `src/utils/movement/movementOffers.ts` | The Movement Offer module. Stamp a card's offers once per `move` node and recipient, only for the attack outcome the card has (at card creation, and when the targets or the outcome change); an offer under a save outcome is shown but never carried. Find the open offer a token carries (null while the Forced Movement and Moves for Free or Movement Tracking toggle is off), settle it after a Movement, and report its outcome for the card |
| `postMovementOfferCard()` | `src/utils/movement/postMovementOfferCard.ts` | Post a Movement Offer that no item activation made: a `movementOffer` card with one synthetic `move` node, born with its offers so the rest of the offer module works on it unchanged. Posts nothing without a recipient |
| `postMovementTriggerCard()` | `src/utils/movement/postMovementTriggerCard.ts` | Post a `movementTrigger` card naming the tokens a finished Movement found, with a button that lets the owner use the item on them |
| `movementCardWhisper()` | `src/utils/movement/movementCardWhisper.ts` | The users a whispered movement card goes to: every GM, each player who owns one of the card's creatures, and the author. The two card posters call it when the rule that posts the card has `whisper` set |
| `matchMovementTrigger()` | `src/utils/movement/matchMovementTrigger.ts` | Whether a finished Movement fires a trigger, and which tokens it found: by event (own or another creature's Movement), relation by disposition, movement kind, spaces this Movement or this turn, and geometry (ends adjacent, enters or leaves Reach, passes through, moves toward) |
| `alliesWithin()`, `areAllies()` | `src/utils/movement/alliesWithin.ts` | The visible allies of a token on its scene within a number of spaces, by disposition; 0 means every ally on the scene. Use it for every rule field that reads "allies within" |
| `gainedPoolIdentifier()` | `src/utils/dicePool/poolGain.ts` | The one test of whether a `dicePool.changed` event is a gain, and for which pool identifier. Every listener that reacts to gained dice uses it |
| `withRuleCharge()`, `hasRuleCharge()`, `spendRuleCharge()`, `useRuleCharge()`, `rulePoolState()` | `src/utils/chargePool/ruleChargeGate.ts` | Let a rule post a card only while a charge pool holds a charge, and spend one when the card posts. Calls for one actor and pool run in turn, so two posts started together cannot share one charge. No limit for an empty identifier or with resource spending automation off. `useRuleCharge()` spends 1 charge before a use and gives it back when the use does not happen. `rulePoolState()` gives the key, label and charges of a rule's pool, and whether the sheet hides it |
| `poolCountText()` | `src/utils/chargePool/poolHeading.ts` | A pool's count as text: `3/5`, or `3` alone for a pool with `hideMax` |
| `findActorToken()` | `src/utils/movement/findActorToken.ts` | The token that stands for an actor, found without the canvas: a synthetic actor's own token, else its linked token in a started combat, then on the viewed scene, the active scene or any scene |
| `markWaypointsPastOffer()` | `src/utils/movement/markWaypointsPastOffer.ts` | Mark the part of a planned drag past a Movement Offer so the token ruler draws it as core draws an unreachable path, and note how many offered spaces each waypoint has used for the ruler label; never shortens the dropped path |
| `markMoveBands()` | `src/utils/movement/markMoveBands.ts` | Mark each planned waypoint of a drag that uses the creature's own movement with the Move it falls in (Speed spaces per Move, counted on from its own movement earlier in the history, by cost); only a creature with no Speed for the action is drawn as unreachable; never shortens the dropped path |
| `movementOfferMeasure()` | `src/utils/movement/movementOfferMeasure.ts` | Whether a Movement Offer's spaces are counted by cost or by distance. The token ruler and the card settlement both read it, so they always agree. |
| `queueMovementOfferWrite()` | `src/utils/movement/queueMovementOfferWrite.ts` | Run a write to the Movement Offers on the cards after every write queued before it. Use it for any code that replaces a card's `movementOffers` list. |
| `cycleOfferedDragAction()` | `src/utils/movement/cycleOfferedDragAction.ts` | The next movement action for a drag whose token carries a Movement Offer: one ring of the offered movement (null) and the actions core cycles through, forwards or in reverse. |
| `moveColor()`, `moveDie()`, `endsReach()`, `budgetText()`, `readMoveColors()` | `src/utils/movement/rulerDisplay.ts` | The display rules of the token ruler: the colour and die of the Move a waypoint falls in, the last waypoint in reach, the label for an offered movement, and the Move colours read from the CSS variables. |
| `getMoveBandOptions()` | `src/utils/movement/moveBandOptions.ts` | How a character's own movement splits into Moves while it is dragged on its own turn in a started combat: each Move up to the Speed of the movement action, with no limit on how many; null otherwise. No setting turns it off |
| `resolveArmedMovementOffer()` | `src/utils/movement/resolveArmedMovementOffer.ts` | Records on the cards what came of the offers a token carries once it finished moving: the offer the drop named is taken with the spaces covered, and every other open offer to that token is unused. Runs on the primary active GM |
| `resolveMoveDistance()` | `src/utils/movement/resolveMoveDistance.ts` | A `move` node's distance in spaces for one recipient: the size override for the recipient's size or the formula, evaluated against the feature user's roll data with `@speed` as the recipient's walk speed; floored, never negative, 0 when unreadable |
| `currentActorTransform()`, `startActorTransformation()`, `endActorTransformation()`, `repairActorTransformation()`, `actorTransformationRefusal()` | `src/utils/actorTransformation/` | The Transformation module: read the Form an actor is in, start one, end it, finish the ends that stopped, and why a start cannot happen. A Form is one effect on the actor. Every way to end reaches `finishEnds()`, through the effect hooks or a call. |
| `holdsActorTransform()`, `isOffActorTransform()`, `ACTOR_TRANSFORM_PART_FLAG`, `actorTransformIdOf()`, `isWithoutItsActorTransform()`, `isEffectWithoutItsActorTransform()` | `src/utils/actorTransformation/` | An effect that holds a Form, and one that is off or expired, so the Form must end. A part of a Form (an item or an effect) has the id of the Form's effect in `ACTOR_TRANSFORM_PART_FLAG`. A part whose Form is not on does nothing: readers of items and effects must skip it. |
| `openActorTransformWindow()`, `actorTransformControl()` | `src/utils/actorTransformation/` | The Transform window for an actor, and the Transform or End transformation control that a user has. |
| `canActorTransformByHand()`, `warnRefusal()` | `src/utils/actorTransformation/` | Whether a user can transform an actor by hand and end it, and the warning that tells why an actor did not transform. |
| `creatureStats()`, `actorNumbers()`, `resolveActorTransformNumbers()`, `applyActorTransformNumbers()` | `src/utils/actorTransformation/` | The numbers of a Form: what a creature gives from its stored data (a hero gives only its speeds), the full own numbers of an actor from its prepared data, and the result of Keep, Use higher and the creature's number for each row. `applyActorTransformNumbers()` is the last step of `prepareData`: it puts the saves, the speeds and a hero's Defend base on top. The Transform window shows the same result. |
| `actorTransformMaxHp()`, `applyActorTransformMaxHp()` | `src/utils/actorTransformation/` | The maximum HP of a Form that does not keep the actor's HP: the creature's, or a custom number or formula with no dice (null when it is not 1 or more). `applyActorTransformMaxHp()` sets it in `prepareDerivedData`, before the tags and the health states read it. |
| `BEFORE_ACTOR_TRANSFORM_FLAG`, `beforeActorTransformOf()`, `valuesBeforeActorTransform()`, `giveBackBeforeActorTransform()`, `syncUnlinkedValues()` | `src/utils/actorTransformation/` | What goes back at the end of a Form: the start stores the values that do not stay (HP, temp HP, Wounds, dice pool faces) in a flag on the actor, and the end sets each one back once and removes the flag. The actor of an unlinked token only acts on its own flag. `syncUnlinkedValues()` gives the unlinked tokens with their own values the Form of their base actor, and their values back. |
| `hpForUndo()` | `src/utils/actorTransformation/hpForUndo.ts` | The HP and temp HP that an Undo of damage gives back. Read it before the damage; when the damage ended a Form at 0 HP, it gives the values that the end gave back, because an Undo cannot start the Form again. |
| `prepareUnusable()`, `unusableReason()`, `keepGroupOf()` | `src/utils/actorTransformation/` | Whether an item, or `UNARMED_STRIKE`, is Unusable in the actor's current Form, and the language key of the reason. Class and subclass items and the Form's own items always stay; then a single tick decides, then the item's Keep group. A part of a Form that is not on gives `ACTOR_TRANSFORM_ENDED_REASON`. In data preparation, before core applies the effects of the items, the actor finds its Form once and `prepareUnusable()` sets this on each item as `item.unusable` (the reason, or null). Code that reads an actor's items reads that field; `unusableReason()` reads it, or the Form for `UNARMED_STRIKE`. Nothing is stored in the database. |
| `prepareStepUses()`, `useItemFromCard()`, `pickStepItem()`, `usableItemsOf()`, `beforeCardSteps()`, `spellCopyRef()`, `spellCopyOf()`, `prepareStepItemUse()` | `src/utils/useItemStep/` | The Use an Item step. `prepareStepUses()` prepares the uses of the steps before the card in the first part of a use, with the action total; the first item's finish runs them after its costs. `useItemFromCard()` is the button on the card: once, for the card's owner or a GM. `pickStepItem()` is the item the actor has and can use, the player's pick, or a refusal with the reason, also for a chain. `usableItemsOf()` is the items with these identifiers that the actor has and can use. With Cast a copy, `spellCopyRef()` stands in for a compendium spell the actor does not have, `spellCopyOf()` makes its copy (on the actor, not in its items), and `prepareStepItemUse()` prepares the use of an own item or a copy. |
| `offerFreeUse()`, `freeUseFromLine()`, `closeChoice()`, `withFreeNormalUse()`, `prepareChargedUse()`, `noChargeText()`, `spellsInTiers()`, `spellTiersText()` | `src/utils/useItemFree/` | Use an Item for Free beyond at once. `offerFreeUse()` puts a line with a **Use** button on the card of an event; `freeUseFromLine()` is its click. `closeChoice()` removes the other open lines of a Choose one name on a card, with their moves. `withFreeNormalUse()` makes a normal use free when a rule says so, and `prepareChargedUse()` spends a free use's charge at the finish. `noChargeText()` says why a free use has no charge. `spellsInTiers()` lists the spells a caster knows, can use and can cast now in a tier range, with the school filters, `spellSchoolTest()` is that school filter alone, and `spellTiersText()` names the range. |
| `lineChoice()` | `src/utils/chat/lineChoice.ts` | The Choose one name of a rule's line for its creature, which Use an Item for Free and Move for Free share. |
| `refuseUnusable()`, `usedItemAt()` | `src/utils/actorTransformation/refuseUnusable.ts` | Stop a use: true, with the warning "{name}: {reason}", when one of the items, or `UNARMED_STRIKE`, is Unusable now. `usedItemAt()` gives the item at a uuid, such as the feature of a line or of a row on a card. Call it at the start of a use and again after each window, before anything is spent. Lists of choices filter on `item.unusable` instead. |
| `rulesThatRun()` | `src/utils/actorTransformation/rulesThatRun.ts` | The rules of one item that run now. Use it wherever code reads `item.rules` or rule sources of an actor's items instead of `actor.rules`. A part of a Form that is off has none; an Unusable item keeps only the rules of a kept number, of a number that is always the actor's own (ability scores, skills, Wounds, Hit Dice), and its pool rules. It reads `item.unusable`; data preparation gives the Form that it found, other callers leave `form` out. |
| `actorTransformAbilities()`, `actorTransformAbilityKindOf()`, `ACTOR_TRANSFORM_PART_CREATE`, `isActorTransformPartCreate()` | `src/utils/actorTransformation/` | The creature's abilities that a Form gives: copies of its monster abilities of the ticked kinds, with new ids, made only with `ACTOR_TRANSFORM_PART_CREATE`. Every other create removes the link to a Form. `actorTransformAbilityKindOf()` is the kind of a monster ability (features, actions with the attack sequence, Bloodied, Last Stand). |
| `SHIPPED_ACTOR_TRANSFORM_PRESETS`, `actorTransformPresetStore` | `src/models/activeEffect/nimbleEffectChoices.ts`, `src/utils/actorTransformation/actorTransformPresetStore.ts` | The presets of the Transform window: the four that come with the system, and the ones that a GM saved in the world setting `actorTransformPresets`. A preset holds all the settings of a Form but no single item ticks. A Form keeps its own copy, so a later change to a preset does not change it. |
| `equipmentCounts()` | `src/utils/actorTransformation/equipmentCounts.ts` | Whether equipped armor, a shield or a weapon counts now. An Unusable one stays equipped but does not count, except armor and shields while the Form keeps the armor. |
| `withoutRefills()` | `src/utils/actorTransformation/withoutRefills.ts` | A pool rule of an Unusable item as the pool code reads it: it still shapes its pool, but adds no refills. |
| `refuseWhileActorTransformed()`, `END_FIRST` | `src/utils/actorTransformation/refuseWhileActorTransformed.ts` | Stop a level change or a change of options while the actor is in a Form: true, with the warning "End the transformation first.". A list of what a rest offers shows `END_FIRST` as its reason instead. |
| `keptTempHp()` | `src/utils/actorTransformation/keptTempHp.ts` | On a change of form, what stays of the temp HP linked to the current Form, when its setting keeps them, and the temp HP from before the first Form. |
| `preparedMaxHpOption()`, `PREPARED_MAX_HP_KEY` | `src/utils/actor/preparedMaxHpOption.ts` | The update option of a write after which the prepared maximum HP can differ, as at the start or end of a Form. Bloodied, Dying and Last Stand follow it with no change of the stored HP. |
| `actorArmorType()`, `monsterArmorOf()` | `src/utils/actor/` | The monster armor that an actor has now: its own text armor, or the armor of its Form when the Form does not keep the actor's armor. Null means a hero's own armor, with its number for Defend. Damage, tags, the chat targets and the sheets read this one answer, never the type of actor. `monsterArmorOf()` reads one armor value: a text gives its type, anything else gives null. |
| `syncTokenSizes()`, `ACTOR_TRANSFORM_SIZE_OPTION` | `src/utils/actorTransformation/` | Give all tokens of an actor the size of its Form, or their own size again. Nothing else changes the size of tokens for a Form, except the creation of one. Its updates have the option `ACTOR_TRANSFORM_SIZE_OPTION`. Core sees a change of size as a move, so code that reads moves must ignore them. |
| `lookOnCard()`, `nameOnCard()` | `src/utils/chat/cardLook.ts` | The image and the name that a chat card shows for a creature. Use them in place of the live ones: a Form that starts or ends later does not change a card. |
| `droppedData()` | `src/utils/documents/droppedData.ts` | The drag data of a dropped Item or Actor, or null for something else. |
| `settledTokenImage()` | `src/utils/tokens/settledTokenImage.ts` | The image of a token after its animation. While a token animates to another image, `texture.src` still has the one before. |
| `countAdjacentEnemies()`, `ADJACENCY_QUALIFIER` | `src/utils/tokens/tokenAdjacency.ts` | Count enemy tokens adjacent to a given token; footprint-aware through `spacesBetween()`, honouring the core Grid Diagonals setting; accepts position overrides for pre-commit token moves |
| `tokenHoverIn()`, `tokenGroupHoverIn()`, `tokenHoverOut()` | `src/utils/tokens/tokenHoverHighlight.ts` | Draw/remove a PIXI ring on canvas tokens on hover; `tokenGroupHoverIn` highlights multiple tokens simultaneously (used for monster stacks) |
| `isOut()` | `src/utils/combat/isOut.ts` | Whether a creature is out of the fight: dead, or its combatant is defeated. Use it to leave such creatures out of lists and effects |
| `readToggledEffects()`, `computeNextToggledList()`, `getToggledTargetTags()`, `TOGGLED_EFFECTS_FLAG_KEY` | `src/utils/actor/toggledEffects.ts` | Relational "marked target" tracking for the `markTarget` rule — read/update the marking actor's flag list, compute capacity-bounded eviction (or end every earlier mark when `endEarlier` is set and the cap is finite), and emit `target:<flagKey>` domain tags (e.g. `target:quarry`) only for the marking actor |
| `effectiveVariants()`, `offersVariantChoice()`, `canonicalVariant()`, `addVariant()`, `removeVariant()` | `src/utils/classProgression/ancestryVariants.ts` | An ancestry's variant names — the kinds of people it covers ("Dryad", "Shroomling"). Normalizes a stored list (trims, drops blanks, dedupes case-insensitively, keeps authored order), reports whether two or more remain so character creation offers a choice, resolves a submitted name to the ancestry's own spelling (or `null` when it offers no such name), and adds/removes one for the sheet's authoring control |
| `getActiveConditionalBonuses()`, `buildTargetDomain()` | `src/utils/actor/conditionalBonuses.ts` | Discovery + target-domain helpers for the `conditionalBonus` rule — surface the per-attack advantage/damage choice for the activation dialog and build the target domain (own `target:*` tags plus relational toggled-effect tags) shared by the dialog and `ItemActivationManager` |
| `firesCritTriggers()` | `src/utils/reroll/firesCritTriggers.ts` | Whether an attack fires when-crit abilities: it is a crit, or a reroll discarded a crit and its rule says the discarded crit still triggers them. Damage and effects follow the roll that stands; only triggers read this. Use it for every when-crit check |
| `critTriggerOutcome()` | `src/utils/reroll/firesCritTriggers.ts` | The attack outcome as when-crit and when-miss triggers read it: a discarded crit that still triggers counts as a crit and not a miss. Use it where a trigger needs the whole outcome, not only the crit check |
| `isRollUseRule()`, `rollChangeKindOf()`, `ROLL_CHANGE_KINDS` | `src/utils/reroll/rerollEntries.ts`, `src/utils/incomingReactions/incomingReactionEntry.ts` | Which rule types give Change This Roll rows (one table, `ROLL_USE_RULES`, with the types that give rows only with Feature Effects off) and what a row does. The row executor in `cardRerolls.ts` has one step for each `RollChangeKind`, so a new kind is a type error there until it has a step |
| `collectRerollEntries()`, `usableRerollEntry()`, `offerStands()`, `findRerollRule()`, `rerollRuleKey()`, `withNewRerollEntries()`, `nextAutomaticReroll()` | `src/utils/reroll/rerollEntries.ts` | The reroll gate. Collect the entries and the rerolls that happen by themselves that the `reroll`, `changeDie`, `makeCrit` and `changeResult` rules give a roll, and with Feature Effects off an `attackOutcome` rule that gives a crit (on an attack, the attacker's and the first target's; on a save, skill check or ability check, the roller's; on any of them, the allies' of the one who rolled, with the ones the scan left out marked), check that a stamped entry still belongs on the roll and can be used now, find the live rule an entry came from, add new buttons to the card without doubles, and pick the next automatic reroll (each rule runs at most once per card) |
| `rerollWithRule()` | `src/utils/reroll/rerollStep.ts` | Reroll with a `reroll` rule, or change a die with a `changeDie` rule: pay its cost, roll again with its changes (or make the change), and build the reroll record the card shows (die size, old and new kept die: the Primary Die with crit or miss, or a check's d20, uses left, Wounds gained). When anything after paying throws, the cost is given back |
| `RollToReroll`, `RerollRollKind` | `src/utils/reroll/rollToReroll.ts` | Which roll a reroll is for: an attack with its delivery, or a save, skill check or ability check with its key |
| `RerollRollTarget`, `RerollableRoll` | `src/utils/reroll/rerollRollTarget.ts` | The seam between the card reroll flow and the roll it replaces. A card gives a target that reads the roll context, finds the roll, and writes the new roll back |
| `damageCardRollTarget()`, `damageRollContext()` | `src/utils/reroll/damageCardRollTarget.ts` | The roll target of an activation card: its primary damage roll |
| `checkRollOfCard()`, `keptD20()` | `src/utils/reroll/checkRollOfCard.ts` | The check a card of a type holds, or null when it is not a check card, and the kept d20 result in a roll's terms |
| `statsInFormula()`, `swapStatInFormula()`, `statsOfRoll()`, `moveLabelledModifier()`, `ROLL_STATS` | `src/utils/reroll/rollStat.ts` | The stats of a roll or a formula, the swap of one stat for another in a formula, and the labelled modifier of a check formula |
| `checkCardRollTarget()`, `checkCardRerollData()`, `createCheckCard()`, `CHECK_ROLL_SLOT` | `src/utils/reroll/checkCardRollTarget.ts` | The roll target of a save, skill check or ability check card: its d20 roll. `checkCardRerollData()` gives the card its roller, reroll buttons and automatic rerolls when it is posted; `createCheckCard()` posts the card and gives the automatic reroll costs back when it is not made. `CHECK_ROLL_SLOT` is the slot a check card's rolling die uses |
| `canPayUseCost()`, `useCostCharges()`, `costUsesLeft()`, `findActorCombatant()`, `actionCostOf()`, `actionPayer()`, `canSpendActions()`, `poolToExpend()` | `src/utils/cost/useCost.ts` | What a use of a reroll, a change of a die, a Defend option or a dice pool costs: a heroic reaction, charges from a charge pool, mana, Wounds and 1 action (now on the hero's turn, else from their next turn). Check the cost and count the uses left. `findActorCombatant()` gives the actor's combatant in the started combat; the action and dice pool queries are what the cost ledger reads |
| `payCost()`, `giveBack()`, `giveBackPart()`, `spendMana()`, `receiptOf()`, `spendCost()`, `spendResourceCosts()`, `spendRuleChargeWithReceipt()`, `turnUseReceipt()` | `src/utils/cost/costLedger.ts` | The cost ledger: pay a use's cost (heroic reaction, actions, 1/turn use, charges, dice pool, Mana, Wounds) and give it back from its `CostReceipt` (`{ cost, paid }`). `giveBackPart()` gives back the per-die part for dice that did not roll. `spendMana()` is the one Mana write for a cost. `receiptOf()` makes the receipt of Mana or pool charges a use took (none: a use that cost nothing). With resource spending automation off, only the heroic reaction is spent. An item use gives its receipt back when a step after the payment throws. `spendCost()` spends one Spend or Sacrifice cost of any kind and records it on the paid record. `spendResourceCosts()` spends the Spend or Sacrifice costs of an item use in order, asks to confirm a use beyond what the creature has, and gives back what it took when a cost fails. `spendRuleChargeWithReceipt()` spends the charges of a rule that fired and gives their receipt. `turnUseReceipt()` is the receipt of a 1/turn use |
| `UseReceipt` | `src/utils/cost/useReceipt.ts` | All that one item use spends before its card: ledger receipts, and a `GiveBackStep` for each other change (pool nodes, pool dice, Held Changes, the dual wield use, the cast's concentration). `giveBack()` gives it all back, the last spend first, when the card fails. `charges` is the card's charge record (`chargeConsumption`): the charges of the roll window, then the fixed charge cost (`recordCharges()`, given back by its own step) |
| `resourceKind()`, `RESOURCE_COST_KINDS`, `AMOUNT_COST_KINDS`, `canSpendResource()`, `spendResource()`, `returnResource()`, `goesBeyond()`, `costsGoingBeyond()`, `applyBeyondConsequence()`, `variableRangeOf()`, `settleResourceCost()`, `lowestAmountOf()`, `fixedAmountOf()`, `isRolledCost()`, `wholeAmount()`, `manaOf()`, `woundRoomOf()` | `src/utils/cost/resourceCost.ts` | One cost in mana, HP, temp HP, Wounds or Hit Dice (`ResourceCost`). `resourceKind()` is the one table of what each kind reads, writes, has and can reach; read it in place of a switch on the kind. `AMOUNT_COST_KINDS` are the kinds of one amount; Hit Dice are spent by size in `hitDiceCost.ts`, not by `spendResource()`. Check, settle (a chosen or rolled amount) and spend one cost, and give it back. `wholeAmount()` is a whole amount of 0 or more |
| `hitDiceRowsOf()`, `hitDiceHave()`, `hitDiceKey()`, `hitDiceBoundsOf()`, `hitDiceRowRange()`, `pickHitDice()`, `hitDiceCount()`, `hitDiceFormula()`, `hitDiceMaximum()`, `maximizesHitDice()`, `settleHitDiceCost()`, `takeHitDice()`, `returnHitDice()` | `src/utils/cost/hitDiceCost.ts` | A Hit Dice cost: the sizes the hero has, the range of each size's stepper, the picks of a use (kept to what the hero has and to the cost's least and most), one roll of the picked dice (with the Field Rest maximum when the cost uses it), and the take and give back of each size, temporary dice first |
| `cardCostLine()`, `cardCostsOf()`, `resourceCostText()`, `rollWindowCostParts()`, `woundsWord()` | `src/utils/cost/resourceCostWords.ts` | The words of a cost: "3 mana", the card "Cost:" line, and the spend and sacrifice parts of the roll window line. `cardCostsOf()` gives the card records of what a use took, without a cost that took nothing |
| `resourceCostsOfUse()`, `settleResourceCosts()`, `resourceCostRefusal()`, `refuseResourceCosts()`, `resourceCostRollData()`, `hasResourceCostRules()` | `src/utils/cost/itemResourceCosts.ts` | The Spend or Sacrifice costs of an item use: read them from its rules, settle them, give the notice for the first cost the creature cannot cover (`refuseResourceCosts()` also shows it), and the `@cost` roll data |
| `emptyPoolNotice()`, `spendPoolUses()` | `src/utils/cost/poolUses.ts` | The pools of the options a use turned on: the notice for the first pool with no use left, and the spend of one use of each pool, with the receipts. When a pool has no use left, the uses already spent are given back |
| `withCastMana()`, `readsCastMana()` | `src/utils/cost/castManaCost.ts` | A cost amount that reads `@castManaSpent`, worked out for the mana the cast spends on the spell |
| `withCostChange()` | `src/utils/combat/withCostChange.ts` | An action or mana cost after the change of an option. A cut stops at the minimum and never raises a cost that is already lower |
| `askOnce()` | `src/utils/cost/askOnce.ts` | Wraps a question so that it is not asked again after a yes, unless its arguments change. An item use checks its costs in both of its parts with the same question |
| `refuseChargeCosts()`, `freeUseOf()` | `src/utils/chargePool/refuseChargeCosts.ts` | Whether a hero does not have the charges for a use of an item, with the notice of the reason. An item use asks it once, in the quote of its costs. `freeUseOf()` reads from a use's hook context what the use is free of |
| `withFixedChargeCost()` | `src/utils/cost/fixedChargeCost.ts` | The costs of an item use with the Charge Consumer costs of the item: quoted first, spent after the other costs and before the card. The consumers on one pool add up; a pool that cannot pay refuses the use and gives the other costs back. Until the card is out, the pool tags read the charges as not yet spent |
| `giveItemUseRecovery()` | `src/utils/chargePool/giveItemUseRecovery.ts` | The recoveries an item use earns, given after its card, written on the card with the line of the spend from the same pool |
| `holdTagsBeforeSpend()` | `src/utils/chargePool/chargePoolTags.ts` | Until the release runs, the charge pool tags of an actor read some spent charges as not yet spent, so a rider gated on "the pool still has a charge" fires on the use that spends the last one |
| `chargePoolById()`, `dicePoolById()` | `src/utils/chargePool/chargePoolSync.ts`, `src/utils/dicePool/dicePoolSync.ts` | The one reader of a pool by its id, as a use reads and writes it (the effective pool map) |
| `confirmUsingBeyond()` | `src/utils/cost/confirmUsingBeyond.ts` | Asks the player to confirm a use whose costs need more than the creature has, with the consequence. Resolves true on confirm |
| `approveCastCosts()`, `spendCastCosts()` | `src/utils/spell/spendCastCosts.ts` | `approveCastCosts()` checks the costs of a cast and asks what the caster must confirm, and spends nothing. `spendCastCosts()` does that check itself and spends the costs of a cast in one step: the spell's own cost (mana or a class pool, with its overdraw), then the Spend or Sacrifice costs and the options turned on, then their pool uses. Checks the spell's cost first, then each option against what is left |
| `chosenCastCostChange()`, `spellManaWithOptions()`, `settleChosenUseOptions()` | `src/utils/spell/spellUseOptions.ts` | What the chosen Spell or Attack Options change and cost, and the mana of the spell with them. A set mana is final; else the Spell Mana Cost change applies, then each option's mana change |
| `useOptionGroups()`, `SPEND_GROUP` | `src/utils/useOption/useOptionGroups.ts` | The Spell or Attack Options an actor can turn on where a test holds, in groups: one per Charge Pool, one per option with no pool, and the "Spend" group of the options that take the place of the spell's cost |
| `useOptionGroupsOfItem()`, `offersActionCostChange()`, `addPickRiders()`, `spellCostWithOptions()`, `settleUseOptions()` | `src/managers/itemActivation/useOptionActivation.ts` | The Spell or Attack Options of an item use: the groups of a spell (only at an unlocked tier) or a weapon, the picks of the chosen options, the spell's mana cost with them, and their settled costs and changes |
| `spellManaCostChange()`, `withManaCostChange()` | `src/utils/spell/spellManaCostChange.ts` | The change the caster's Spell Mana Cost rules make to a cast, and a mana cost after a change, never below 0 |
| `isTieredSpell()` | `src/utils/spell/isTieredSpell.ts` | Whether an item is a spell of tier 1 or more |
| `reactionVerb()`, `sortByVerb()`, `reactionVerbIcon()`, `reactionVerbWord()` | `src/view/chat/components/reactionVerbs.ts` | The verb of a card entry (each roll use, Add Damage, Interpose), the icon and word of each verb from one table, and entries in the order Change This Roll lists the rows of one actor. A new roll use in `ROLL_USES` is a type error here until it has a row |
| `prepareReroll()` | `src/utils/reroll/rerollOptions.ts` | The formula and roll options of a reroll: keep the modifiers, drop the results the roll computed, and add the reroll's own roll mode step, primary die bonus and extra damage |
| `rerollRecoveryChange()`, `applyRerollRecoveryChange()`, `rerollChargeConsumption()` | `src/utils/chargePool/chargePoolReroll.ts` | Make the attacker's charge pools and the card's charge lines follow a rerolled attack: take back what the old outcome's recovery triggers gave and give what the new outcome earns |

### Shared Stores

| Store | Location | Purpose |
|-------|----------|---------|
| `keyPressStore` | `src/stores/keyPressStore.ts` | Track modifier key states (ctrl, shift, alt) |

### Managers

| Manager | Location | Purpose |
|---------|----------|---------|
| `ConditionManager` | `src/managers/ConditionManager.ts` | Manage status conditions and effects |
| `HitDiceManager` | `src/managers/HitDiceManager.ts` | Handle hit dice tracking and spending |
| `RestManager` | `src/managers/RestManager.ts` | Process rest actions and recovery |
| `ItemActivationManager` | `src/managers/ItemActivationManager.ts` | The roll window and the rolls of an item use. `choose()` returns the use's `UseChoices` (targets, costs, free use, weapon, origin, option results), which the item reads; `getData()` rolls with them. Its fields are private |
| `ModifierManager` | `src/managers/ModifierManager.ts` | Track and apply roll modifiers |
| `RulesManager` | `src/managers/RulesManager.ts` | Game rules and validation |
| `ClassResourceManager` | `src/managers/ClassResourceManager.ts` | Manage class-specific resources |

### Shared Components

| Component | Location | Purpose |
|-----------|----------|---------|
| `UseMeter` | `src/view/components/UseMeter.svelte` | Remaining attacks, heals or uses shared by sheet rows and the roll window |
| `RadioGroup` | `src/view/components/RadioGroup.svelte` | Single-select radio button group |
| `TagGroup` | `src/view/components/TagGroup.svelte` | Multi-select tag/chip group |
| `DocumentPicker` | `src/view/components/DocumentPicker.svelte` | Drag-drop UUID field, optionally filtered by document type |
| `PrimaryNavigation` | `src/view/components/PrimaryNavigation.svelte` | Main navigation tabs |
| `PrimaryNavigationItem` | `src/view/components/PrimaryNavigationItem.svelte` | Individual navigation tab |
| `SecondaryNavigation` | `src/view/components/SecondaryNavigation.svelte` | Secondary navigation container |
| `SecondaryNavigationItem` | `src/view/components/SecondaryNavigationItem.svelte` | Secondary navigation item |
| `Hint` | `src/view/components/Hint.svelte` | Hint/tooltip text display |
| `SourceTag` | `src/view/components/SourceTag.svelte` | "World"/"Pack" badge marking where a document is sourced from |
| `DieFace` | `src/view/components/DieFace.svelte` | One die result drawn from theme tokens. Props `faces`, `value`, `outcome` (`'crit'`, `'miss'` or null) and `discarded`. The die icon is a mask, and each size sets where its middle face is; the colours are the `--nimble-die-face-*` tokens |
| `ActivationCard` | `src/view/chat/ActivationCard.svelte` | The shell of the spell, feature and object cards: header, costs, targets, template, steps, the shared tail and the Events strip, in one order. A card passes its heading data and the snippets `tags`, `description` and `footer`; `showsSteps` hides targets and steps. A new line for every item card goes here or in `ActivationCardTail`. The fields these cards share are `activationCardFields()` in `src/models/chat/activationCard.ts` |
| `ActivationCardTail` | `src/view/chat/components/ActivationCardTail.svelte` | The end of an item card, shared by `ActivationCard` and the Inline Use rows: granted actions, Chaos, Change This Roll options, charges, the action delta and Concentration, then its `children` |
| `DieValuePicker` | `src/view/chat/components/DieValuePicker.svelte` | Pick a new face for one die: the old die, an arrow, a stepper with a typed value clamped from 1 to the max, lowest and highest chips, and a "Set to N" button. Arrow keys, Home and End step, Enter sets, Escape cancels. When the die has a Primary Die bonus that goes on the set value, a `DieBonusBadge` (same folder) on the new value shows it, and its tooltip names who added it from `primaryDieBonuses`. Props `die`, `feature`, `primaryOutcome`, `primaryDieBonuses`, `sending`, `onpick`, `oncancel` |
| `DocumentLink` | `src/view/components/DocumentLink.svelte` | One document name as a Foundry content link (`a.content-link[data-link][data-uuid]`, which core opens on click and drags), styled as part of the text around it; the plain name when `linkedDocument()` refuses. Prop `link` (`DocLink`). Never inside a `<button>` or an `aria-hidden` element |
| `LinkedText` | `src/view/components/LinkedText.svelte` | A localized sentence whose document names are `DocumentLink`s. Props `key` and `data` (`LinkedData`), or `parts` from `linkedParts()` or `cardEventParts()`. `CardBodyHeader` takes `headingUuid` for the same link on a card title, and a `subheading` of text or `LinkedPart`s |
| `EffectStepRow` | `src/view/chat/components/EffectStepRow.svelte` | One row of a card's Effects part: image, name, an optional Lasts Until line, the button, the "On ..." lines after the click and note lines. Apply Effect and Wound rows use it; the view (`applyEffectRow()`, `woundRow()`) gives its props |
