# Agent Guidelines

This file provides guidance for AI assistants working on this codebase.

## Critical Rules

- **Foundry globals**: `game`, `CONFIG`, `Hooks`, `Roll`, `Actor`, `Item` are globals — never import them
- **`.svelte.ts` extension**: Any `.ts` file using runes (`$state`, `$derived`, `$effect`) outside a `.svelte` component must use `.svelte.ts`
- **No Svelte 4 syntax**: No `export let`, `$:`, `on:click`, or `createEventDispatcher()` — use `$props()`, `$derived`, `$effect`, `onclick`
- **No barrel exports**: No `index.ts` re-exports — they cause circular dependency chains
- **Unused vars**: Prefix with `_` (e.g., `_event`), don't delete parameters
- **Don't mutate documents directly**: Use `actor.update()` / `item.update()` — direct assignment won't persist
- **Extend `NimbleBaseActor`/`NimbleBaseItem`**: Never extend Foundry's `Actor`/`Item` directly
- **`@ts-expect-error` not `@ts-ignore`**: Use `@ts-expect-error` with a comment explaining why
- **Don't add new entry points**: All code must be reachable from `src/nimble.ts` via imports
- **Don't modify test infrastructure**: `tests/setup.ts` and `tests/mocks/foundry.js` are stable shared infrastructure — fix your test, not the setup
- **English localization only**: Agents may add or modify English source strings in `en.json` but must flag all changes for human review. Never generate, modify, or translate locale files for any other language.
- **Base branch is `main`**: When comparing against remote, creating PRs, or referencing the base branch, always use `main`. The `dev` branch is retired.
- **Never hardcode `'nimble'` as the system id**: Always import `SYSTEM_ID` from `#system` (or `SYSTEM_PATH` for `systems/<id>/...` asset paths). The dev rolling release rebuilds under a different system id (`nimble-dev`), and hardcoded `'nimble'` literals silently break flags, settings, sheet registration, and pack UUIDs in that build. This applies to:
  - **Flag scope:** `actor.setFlag(SYSTEM_ID, ...)`, `getFlag`, `unsetFlag`
  - **Flag paths:** `` `flags.${SYSTEM_ID}.X` `` (or use the existing `*RuleConfig.flagPath`/`flagScope` constants when applicable)
  - **Property access:** `actor.flags[SYSTEM_ID]`, not `actor.flags.nimble`
  - **Settings:** `game.settings.get/set/register(SYSTEM_ID as 'core', ...)`
  - **Sheet/keybinding registration:** `Actors.registerSheet(SYSTEM_ID, ...)`, `game.keybindings.register(SYSTEM_ID, ...)`
  - **Asset paths:** `` `${SYSTEM_PATH}/icons/foo.svg` `` instead of `'systems/nimble/icons/foo.svg'`
  - **Custom hook names:** use `systemHookName('suffix')` from `#system` (e.g. `systemHookName('damageApplied')` → `nimble.damageApplied` / `nimble-dev.damageApplied`) for both `Hooks.call`/`callAll` emitters and `Hooks.on` listeners, so they stay in lockstep across installs. Never write a literal `'nimble.X'` hook string. The dicePool/chargePool emit helpers build their names this way (`systemHookName(\`dicePool.${hook}\`)`); listeners use `systemHookName('dicePool.changed')` directly.
  - **Object-literal scope keys:** use a computed key `[SYSTEM_ID]:` (or `[*RuleConfig.flagScope]:`) — never a literal `nimble:` key. This applies to flag bags (`flags: { [SYSTEM_ID]: {...} }`) and `Document#update` option scopes (`{ [SYSTEM_ID]: { skipDicePoolSync: true } }`).
  - **Aliased flag access:** `const f = item.flags; f[SYSTEM_ID]` — not `f.nimble`. The scope key is still the system id even when the `flags` object is dereferenced through a local.
  - **Audited exceptions:** `game.nimble` (our own arbitrary API namespace on `game`, assigned and read with the same literal key — self-consistent, not id-validated, and referenced by persisted macro command strings) and `Compendium.nimble.*` source ids in `src/migration/**` intentionally stay literal. Note that `dev-rebrand.mjs` does **not** rewrite them — it only globs `packs/**/*.json` — so on the dev build these literals will not match an actor's stored `Compendium.nimble-dev.*` ids. A migration that must resolve them on both installs has to normalize the prefix itself (see `Migration035AncestryBonusSplit`); one that only matches a *snapshot* of past data can leave them alone. The `systemId.test.ts` guard exempts these; new exceptions need an inline `// allow-hardcoded-system-id` comment with justification.
  - **Enforcement:** `src/utils/__tests__/systemId.test.ts` statically scans production source for the forbidden literal forms and fails the build. Run it (part of `pnpm check`) after touching anything in this area.

## References

Before making changes, read the full coding style guide: [docs/STYLE_GUIDE.md](docs/STYLE_GUIDE.md)
Always use MCP context7 for documentation

For detailed technology stack, Foundry VTT integration patterns, and testing infrastructure: [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md)

System internals (read before touching the area):
- [docs/system/rules.md](docs/system/rules.md) — Rules system architecture, lifecycle hooks, and the requirements a new rule type must meet to render in the Rules Builder
- [docs/system/dice-engine.md](docs/system/dice-engine.md) — Dice engine, primary-die mechanics, and extension points
- [docs/system/compendium-translation.md](docs/system/compendium-translation.md) — Babele integration, where compendium translation skeletons live, and how to regenerate them
- [docs/system/actor-sheets.md](docs/system/actor-sheets.md): the new actor sheets (`src/view/actorSheets/`): view model, intents and `perform`, `reveal()`, parts and Storybook
- [docs/system/step-kinds.md](docs/system/step-kinds.md): the steps of the On use tab. One folder for each step kind in `src/stepKinds/`, and how to add a kind

## Quick Reference

### Key Conventions

- **Svelte 5 runes**: Use `$state`, `$derived`, `$effect`, and `$props()` for reactivity
- **TypeScript**: Always use `lang="ts"` in Svelte components and `import type` for type-only imports
- **File extensions**: Include `.ts` in ESM imports for TypeScript files
- **Props types**: Define in separate `types/components/*.d.ts` files, not inline
- **Naming**: PascalCase for components/classes, camelCase for functions/directories
- **Localization**: Use `localize()` from `src/utils/localize.ts` for all user-facing strings
- **Path aliases**: Use `#documents/*`, `#lib/*`, `#managers/*`, `#stepKinds/*`, `#stores/*`, `#system`, `#types/*`, `#utils/*`, `#view/*`

### Engineering Principles
These are mandatory implementation constraints, not slogans.

**KISS**: Use explicit control flow (`if`/`switch`). Avoid dynamic component lookups, runtime string-to-function dispatch, or Svelte action factories that obscure what runs and when. One exception: a typed table with a value for each member of a union (`{ readonly [K in Union]: X }`), such as the step kind registries. A missing member is a type error, so the table shows all that runs. Read it through a guard that rejects other keys, such as `stepKindLookup()`.
**YAGNI**: Every abstraction (utility, store, component) must have a current caller. If a code path isn't supported yet, throw an error, don't add a stub or no-op fallback.
**DRY + Rule of Three**: Two similar blocks in the same file are fine. Extract to a shared utility or component only after the same pattern appears three times across different files, and only if the extracted code respects [Code Promotion Rules](#code-promotion-rules).
**One Export Per File**: Each TypeScript module exports one public function (over 30 lines), class, or store. Related constants and types may share a file. Internal helpers used only by that export stay in the file but are not exported. Svelte components are inherently one-per-file.

### Foundational Principles

1. **Write self-documenting code** — Use descriptive names; avoid abbreviations
2. **Don't repeat yourself** — Check [Shared Code Inventory](docs/STYLE_GUIDE.md#shared-code-inventory) before creating new utilities
3. **Avoid premature optimization** — Write clear code first; optimize only with evidence

### Component Structure

```svelte
<script lang="ts">
  // 1. Type imports (from types/*.d.ts)
  // 2. Component imports
  // 3. Utility imports
  // 4. Store imports
  // 5. Context
  // 6. Props (import type, then $props())
  // 7. Local state ($state)
  // 8. Derived values ($derived)
  // 9. Effects ($effect)
  // 10. Functions
</script>

<!-- Template with loading/empty/error states -->

<style lang="scss">
  /* Scoped styles using CSS custom properties */
</style>
```

### Directory Structure

| Code Type | Location |
|-----------|----------|
| Shared components | `src/view/components/` |
| Sheet components | `src/view/sheets/` |
| Dialogs | `src/view/dialogs/` |
| Stores | `src/stores/` |
| Utilities | `src/utils/<area>/`: `actor`, `chaos`, `chargePool`, `chat`, `classProgression`, `combat`, `cost`, `damage`, `defend`, `demandControl`, `dicePool`, `documents`, `heldChange`, `heroicActions`, `incomingReactions`, `lastsUntil`, `minions`, `movement`, `optionSwap`, `partyInventory`, `reroll`, `rolls`, `saveRequest`, `spell`, `tokens`, `transformation`, `treeManipulation`, `useOption`. Only small helpers with no area stay at the root of `src/utils/`. |
| Step kinds (On use steps) | `src/stepKinds/<type>/`: shape, actions, editor; one registry for each part |
| Document classes | `src/documents/` |
| Data models | `src/models/` |
| Managers | `src/managers/` |
| Module integrations | `src/integrations/` (one file per module, registered in `registerModuleIntegrations()`) |
| Component prop types | `types/components/` |

### Code Promotion Rules

Code lives at the narrowest scope that serves all its callers. Promote only when needed, never preemptively.

| Level | Location | When |
|-------|----------|------|
| **Local** | Same file (top of `<script>` or nearby function) | Only one caller in this file |
| **Feature** | Feature directory (e.g., `src/view/sheets/character/utils.ts`) | 2+ files within the same feature need it |
| **Global** | `src/utils/` or `src/view/components/` | 3+ files across different features need it |

**Rules:**
- Never skip a level — local → feature → global, one step at a time
- The promoting PR must update all existing call-sites to use the new location
- Global utilities must be added to the [Shared Code Inventory](docs/STYLE_GUIDE.md#shared-code-inventory)
- If a "global" helper ends up with callers in only one feature after refactoring, demote it back

### Before Committing

Run `pnpm check` to verify formatting, linting, types, and tests pass.

Use **Conventional Commits**: `type(scope): description` (types: `feat`, `fix`, `chore`, `docs`).

See [Pre-Review Extraction Checks](docs/STYLE_GUIDE.md#pre-review-extraction-checks) for the full checklist.
