---
title: "Rules System"
outline: deep
---

# Rules System

Nimble's **Rules system** is a set of generic, data-driven modifiers attached to items. When an actor prepares its data, the rules on every embedded item run lifecycle hooks that mutate the actor's derived data. This is how class features, magic items, ancestry traits, and homebrew options affect a character without writing per-feature code.

## Design Philosophy

Rules are **intentionally generic building blocks**, not named after specific features. A rule like `abilityBonus` can be used by any item — a class feature, a magic item, a racial trait — to grant an ability score bonus. This generality enables **homebrewing**: game masters can compose any combination of rules on any item to create custom features without code changes.

When creating a new rule type, name it after *what it does* (`speedBonus`, `grantProficiency`), never after a specific feature that uses it.

## Architecture

- **Base class**: `NimbleBaseRule` (`src/models/rules/base.ts`) extends `foundry.abstract.DataModel`.
- **Registration**: `RULE_CLASSES` in `src/config/ruleClasses.ts` maps type strings to classes (`CONFIG.NIMBLE.ruleDataModels`). `registerRulesConfig.ts` derives the i18n label keys (`CONFIG.NIMBLE.ruleTypes`, always `NIMBLE.ruleTypes.<type>`). The class carries its own `group`, `description` and `icon`. `rulesOfType(actor, type)` (`src/utils/actor/actorRules.ts`) reads the rules of one type, typed as their class.
- **Storage**: Plain objects in `item.system.rules` (an `ArrayField` of `ObjectField`). Each entry has `id`, `type`, `disabled`, `priority`, `predicate`, plus type-specific fields.
- **Instantiation**: `RulesManager` (`src/managers/RulesManager.ts`) is created per item in `prepareBaseData()`. It looks up the class from `CONFIG.NIMBLE.ruleDataModels` and instantiates it with the item as parent.

## Lifecycle Hooks

The actor collects all enabled rules from all items, sorts by `priority` (lower runs first), then calls hooks in this order:

1. `prePrepareData()` — during `actor.prepareDerivedData()`. Modify actor system data (bonuses, stats).
2. `afterPrepareData()` — after `actor.prepareData()` completes. Final adjustments.
3. `preCreate(args)` — before item creation on actor. Can grant other items, modify pending items.
4. `preUpdate(changes)` / `afterUpdate(changes)` — around item updates.
5. `afterDelete()` — after item deletion, revert modifications.
6. `preUpdateActor(changes)` — before actor update; can create/delete embedded items.

Additional event hooks (combat, save, rest, item-used, etc.) are dispatched from the corresponding system events. See `NimbleBaseRule` for the full surface.

### Granted Spells

A Grant Spells rule on an item that the creation and level-up windows do not read (`grantsNow`) gives a spell at runtime. `src/hooks/grantedSpells.ts` runs `syncGrantedSpells` (`src/utils/spell/`) after each item, effect or actor change, on the active GM, else on the client of the user who acted. The sync reads the rules that run (`rulesThatRun`, so an Unusable item gives nothing), makes the spells of each grant that starts, flagged `flags.<id>.grantedSpell = { item, rule }`, and deletes the flagged spells of each grant that ended. The actor flag `spellGrants` keeps, for each grant that started, its spell fields and the spells it gave, so a Granted Spell deleted by hand is not made again. When the spell fields of a running grant change, the sync deletes the spells it no longer names and makes the new ones. Any other create of a flagged spell (a drop, a copy) drops the flag in `NimbleBaseItem#_preCreate`.

### Trigger table

A rule with a trigger field does not override the event methods. It returns its triggers from `usedTriggers()` and gets one `onTrigger(fired)` call for each trigger that fires. `TRIGGER_EVENTS` in `base.ts` gives each trigger its event (for example `onKill` → `onActorKilled`, `onSaveFail` → `onSaveResolved`) and the check that the event is the rule's: its actor, the target of a crit, its item. `fired` holds the trigger and the context of its event, so a `switch` on `fired.trigger` gets the right context type. A trigger that is not in the table (an attack outcome, a Form event) does not go through it. `applyCondition`, `freeMove` and `useItemFree` use it.

Two triggers are heard by creatures that the event is not about. `onEnemyMiss` does not read `attackMissed`, which Damage Back uses. On the active GM, each created card, and each card update that changes `system.isMiss` or `system.rows`, goes through `cardMisses` (`src/utils/damage/cardMisses.ts`). Each attacker that missed, against each target, goes to `onCreatureMissed` of every other creature with a token on the attacker's scene. That includes opportunity attacks and each member of a minion group card, but not an area or a card with two or more targets. The rule gives one use for each attacker and target on a card. `onMinionDeath` reads the `killed` rule event (see [Rule events](#rule-events)).

### Rule events

`src/hooks/ruleEvents.ts` turns Foundry hooks into rule events, and `RULE_EVENT_CLIENTS` states the one client that sends each event. A reader calls `onRuleEvent(event, listener)`. An active-GM event is found on every client, and only the active GM sends it, as with `movementFinished`. When no GM is online, no client sends it. An acting-user event comes from a hook that fires only on the client of the user who acted, and that client sends it.

| Event | When | Readers |
| --- | --- | --- |
| `killed` | 0 HP and `isActorDead`. An actor with no HP is not dead. The context has `cardId` when an Apply Damage caused it. | `onActorKilled`, Lasts Until `die`; for a minion, `onMinionDied` of each other creature on its scene (the `onMinionDeath` trigger) |
| `dying` | HP dropped to 0 and the actor is not dead, or someone applied the Dying condition. A Wound that a dying actor gains does not send it. | `onActorDying` |
| `zeroHp` | HP changed to 0, also when the actor is dead. | Lasts Until `zeroHp` |
| `healed` | `hpGained` is above 0. | `onActorHealed`, Lasts Until `healed`, charge `onHealed` |
| `wounded` | HP changed and the actor is Bloodied or on its Last Stand. | `onActorWounded`, Lasts Until `wounded` |
| `bloodied` | HP or max HP changed and the actor is Bloodied. | charge `onBloodied` (first time each encounter) |
| `woundsGained` | `woundsGained` is above 0. | charge `onWound`, `freeMove` `onWound`, `poolDieToMax` `onWound` |
| `turnStart` | `nimbleCombatTurnStart`: the combat document calls it once for each turn start. | `onTurnStart` |
| `turnEnd` | `nimbleCombatTurnEnd`: the combat document calls it once for each turn end. | `onTurnEnd` |
| `roundChanged` | `updateCombat` changed the round, forwards or backwards. | `onRoundChanged` |
| `encounterEnd` | `updateCombat` set `started` to false, or `deleteCombat`. One end for each combat, until it starts again. | `onEncounterEnd`, Lasts Until `combatEnd`, charge and dice pool `encounterEnd`, banked damage reduction expiry |

Acting-user events: `itemActivated` (`useItem` and `unarmedStrike`), `rest`, `initiativeRolled`, `poolGained` (`dicePool.changed`), `chargePoolGained` (`chargePool.changed`) and `actorTransformEvent`. The rules read them through `onItemActivated`, `onRest`, `onInitiativeRolled`, `onPoolGain`, `onChargePoolGain` and `onActorTransformEvent`. The `useItem` listeners that open a dialog on the user's client (for example `freeAssessOnUse.ts`) read the hook, not the event.

A rule does not check the client for these events: the dispatch does.

### `onTurnStart(context)`, `onTurnEnd(context)` and `onPoolGain(context)`

`onTurnStart` and `onTurnEnd` come from the `turnStart` and `turnEnd` rule events, once for each turn, on the active GM. The context holds the combat, the combatant, the actor and `place` (the round and the turn index). A player who ends their turn runs no rules on their own client. The End Turn button of a player asks the active GM to advance the turn (`requestAdvanceCombatTurn`), so the combat document and its backstops run on the GM. A turn handed to another combatant ends the turn of a hero with no actions left once.

`onPoolGain` fires when one of the actor's dice pools gains dice, on the client that changed the pool (the `nimble.dicePool.changed` hook). Spent dice that go back to the pool (`reason: 'refund'`, for example after a reroll removes the crit they were spent on) are not a gain. The context holds `actor`, `poolIdentifier` (the bare identifier, with the `actor:` prefix removed) and `poolLabel`. `src/hooks/ruleEvents.ts` sends both as rule events, and `src/hooks/ruleEventDispatch.ts` dispatches them through the same `dispatch()` as every other event, so the `applyRuleEffects` toggle gates them unless the rule lists them in `alwaysDispatchedEvents`.

`onChargePoolGain` fires when one of the actor's charge pools gains one or more charges, on the client that changed the pool (the `chargePool.changed` hook, and only when the stored count goes up). The context has the same shape. A dice-pool gain does not fire it, and a charge-pool gain does not fire `onPoolGain`.

### `onSaveResolved(context)`

`src/hooks/saveResolved.ts` fires the system hook `nimble.saveResolved` on the active GM, from `createChatMessage` and `updateChatMessage`. It fires when a save card has a known result (`checkResultOfCard`) that differs from the card's `system.reportedSaveResult`, and writes that field first, so a reload or an unchanged write does not fire again. A card that never had a result fires nothing. A result that stops being known (for example after Remove on a save with no DC) fires `unknown`. The context holds `actor`, `saveType` (the save key), `outcome` (`pass | fail | unknown`) and `messageId`.

`applyCondition` with an `effectId` (picked with the `itemEffectPicker` widget, read through `itemEffectOf`) applies a copy of that item effect in place of the bare condition: the self triggers and `onItemUsed` go through `payloadFromEffect` and `applyEffectToActor`, with the rule's item as source. Its card nodes (`getActivationCardNodes`) carry the `effectId` and `effectItemUuid` (the rule's item, which is not always the card's item), so the card's Apply Effect button applies the same copy. With no effect, the rule applies the bare condition with no Lasts Until.

`applyCondition` with trigger `onSaveFail` stamps the effect it creates with the flag `saveFailSource` (`messageId`, `itemUuid` and `condition`). The flag does not use the rule id, because a rule source with no id gets a new one each time it is built. On `pass` or `unknown` the rule deletes only the effects whose flag matches the card, its item and its condition, and does not test its predicate. A condition the actor already held gets no flag, so it stays. `applyCondition` lists `onSaveResolved` in `alwaysDispatchedEvents`: with Feature Effects (`applyRuleEffects`) off, a `fail` adds nothing, but a `pass` or `unknown` still deletes the effect of an earlier fail. `ruleEventDispatch.ts` sends the results of one card to the rules one at a time, so a `pass` that comes right after a `fail` finds the effect of that fail.

### `onMovementFinished(context)`

Fires once per finished token Movement (one drag; a Teleport is reported too, with kind `teleport` and zero spaces) when the Movement Tracking toggle is on. The system hook `nimble.movementFinished` carries a `MovementRecord` on every client; the active GM dispatches it, in order and awaiting each, to the mover's rules first and then to the rules of every other actor with a token on the same scene. Like every other lifecycle event it is also skipped when `applyRuleEffects` is off. The context holds `record` (token, actor, movementId, kind `regular | free | forced | teleport`, action, origin, stop, path, spaces, spacesThisTurn, stopped, user, and `offer`: the Movement Offer the drop named, or null), the observing `actor` and `token`, and `isMover`. Use `reachChanges(record, observerToken, reach)` from `src/utils/movement/reachChanges.ts` to learn whether the mover entered, left or passed through the observer's Reach.

The `movementTrigger` rule reads these records. It tests its predicate, stops unless both the observer's token and the mover's token are in a started combat (`isInStartedCombat`), then runs `matchMovementTrigger` (`src/utils/movement/matchMovementTrigger.ts`) on the record, and posts a `movementTrigger` chat card through `postMovementTriggerCard`, spoken by the observer's token. The card lets the owner use the owning item on the tokens the match found. It never deals damage and never moves a token. While the rule's `whisper` field is set (the default), the card is a whisper to the users `movementCardWhisper` (`src/utils/movement/movementCardWhisper.ts`) names: every GM, the players who own the observer's actor, and the author. The creatures the card names are not in the list, because only the item's owners can use the card. The list is set when the card posts, so a later change of ownership does not change who sees it. The rule lists `onMovementFinished` in `alwaysDispatchedEvents`, so `applyRuleEffects` does not stop it; the hook itself fires only while Movement Tracking is on.

### Rules that post a Movement Offer

`freeMove` posts a standalone `movementOffer` chat card through `postMovementOfferCard` (`src/utils/movement/postMovementOfferCard.ts`). The card carries one synthetic `move` node and is stamped with its offers before it is created, so arming, the drag tag, settling and lapsing work the same as for an activation card. Each trigger posts on exactly one client: `onActivation` (this item's `onItemActivated`) and `onInitiativeRolled` on the acting client, `onTurnStart` (through the trigger table) once on the active GM, `onCritReceived` (`onAttackReceived` with `isCritical`) on the GM who applied damage, `onPoolGain` on the client that changed the dice pool, and `onChargePoolGain` on the client that changed the charge pool. When the event carries no token, the rule finds the actor's token with `findActorToken` (`src/utils/movement/findActorToken.ts`), which does not read the canvas; `onCritReceived` first looks for the struck actor's token among the attack card's targets. The rule lists these lifecycle methods in `alwaysDispatchedEvents`, so `applyRuleEffects` does not stop it. It posts nothing while the Forced and Free Movement toggle is off, and that toggle counts as off while Movement Tracking is off. The card is public unless the rule's `whisper` field is set. Then it is a whisper to every GM, the players who own the source or a creature that gets an offer, and the author. Foundry sends a whisper to every client and only hides it in the chat log, so a whispered card still arms the token on every client.

`freeMove` takes a `chargePoolIdentifier`: when set, the rule fires only while that pool holds a charge and spends one when its card posts (`src/utils/chargePool/ruleChargeGate.ts`). Calls for one actor and pool run in turn (`withRuleCharge`), so two offers started in the same tick, for example two combatants of one actor rolling Initiative together, cannot share one charge. `movementTrigger` has no charge field, because its card only offers the item: a limited item gates the rule on the `self:<identifier>ChargePool` predicate tag, and the item's own charge consumer spends the charge when the player uses it.

## Key Patterns

- **Guard with `isOnActor`**: Always start `prePrepareData()` with `if (!this.isOnActor) return;`. A rule on an item that is not on an actor, or on an effect that does not change an actor, has no actor to change.
- **Parent document**: a rule's parent is an item or an Active Effect. `this.parentDocument` holds the rule; use it for keys and labels. `this.actor` is the creature the rule changes. `this.item` is the item, or for an effect the item in its `origin`, and can be null or on another actor. A rule type that needs an item as parent sets `static worksOnEffects = false`; an effect's rules manager refuses it. A rule type that works only on an effect sets `static worksOnItems = false`; an item's rules manager refuses it, and the Rules Builder of an item does not offer it. A rule type that keeps working while its object is not equipped, also stowed, sets `static worksWhileNotEquipped = true` (Grant Spells, Charge Pool, Charge Consumer); the equip toggle of an object that is not a weapon, armor or shield leaves such a rule on (`equipToggleRules`). A rule type that is read only from some item types lists them in `static itemTypes` (null is every type), or overrides `static itemTypesFor(data)` when the list depends on the rule's data. This does not stop the rule: the Rules Builder shows a warning on a rule whose item type is not in the list, and the picker still offers every type. `src/models/rules/__tests__/ruleItemTypes.test.ts` holds the list of each rule type that does not work on every type, and fails for a rule type that gets a list from its parent class.
- **Predicate testing**: `this.test()` checks domain tags from the predicate. An empty predicate always passes.
- **Formula resolution**: `this.resolveFormula(formula)` evaluates against the actor's roll data and returns a number.
- **Forward declarations**: Use local interfaces for `NimbleBaseActor` / `NimbleBaseItem` to avoid circular imports — see the pattern in `base.ts`.
- **Mutate via `foundry.utils.setProperty()`**: e.g., `foundry.utils.setProperty(actor.system, 'abilities.str.bonus', newValue)`.

## Predicates & Domain Tags

Every rule has a `predicate` field (a `PredicateField`) that gates whether the rule applies. When `this.test()` is called, the predicate is evaluated against the actor's **domain** — a `Set<string>` of tags describing the actor's current state.

### Predicate syntax

#### Leaf forms

```jsonc
// Atomic — key:value must exist in domain
{ "armor": "unarmored" }           // domain.has("armor:unarmored")

// Array OR — at least one value must match
{ "armor": ["unarmored", "light"] } // domain.has("armor:unarmored") || domain.has("armor:light")

// Binary — min / max / equal against numeric tag suffixes
{ "level": { "min": 5 } }          // any "level:N" in domain where N >= 5
```

A `min`/`max` binary op requires the keyed tag to be **present** in the domain: if no `key:N` tag matches, the op fails (it does not vacuously pass). This is what makes `{ "alliesAdjacent": { "min": 1 } }` correctly fail when no allies are adjacent. Note this applies to `max` too — a count-style tag that is simply absent at zero (e.g. `enemiesAdjacent`, which is only emitted for counts above zero in combat) makes `{ "enemiesAdjacent": { "max": 2 } }` fail rather than treating the absent tag as "0 enemies". Gate such rules on presence explicitly (e.g. combine with an in-combat atom) if you need the zero case to pass.

#### Composition with `$and` / `$or`

For tags whose value is already part of the key (e.g. `self:bloodied`, `target:concentrating`) or for combining tags across namespaces, use the `$and` / `$or` operators. Their value is an array — each element is either an **atom string** (presence-checked against the full tag) or a **sub-predicate object** for nesting.

```jsonc
// AND — every atom must be present
{ "$and": ["self:raging", "self:bloodied"] }

// OR — at least one atom must be present
{ "$or": ["self:bloodied", "self:dying"] }

// Berserker: raging AND (bloodied OR dying) — nest with a sub-predicate object
{
  "$and": [
    "self:raging",
    { "$or": ["self:bloodied", "self:dying"] }
  ]
}

// Mix atoms with other leaf forms inside the array
{
  "$and": [
    "self:bloodied",
    { "armor": "unarmored" },
    { "level": { "min": 5 } }
  ]
}
```

The top-level object is an implicit AND over its entries, so you can combine a `$or` with other leaf forms at the top level:

```jsonc
{
  "armor": "unarmored",
  "$or": ["self:bloodied", "self:concentrating"]
}
```

`$and: []` is vacuously true; `$or: []` is vacuously false.

### Domain tags

Tags are populated during `_populateDerivedTags()` in actor data prep, before rules run.

#### Lifecycle timing — which tags are available when

Not every tag exists at every lifecycle phase. Three populating points, in order. `size:*` comes between the first two:

1. **`prepareBaseData()` → `_populateBaseTags()`** emits `disposition:*`. Available everywhere downstream. `prepareEmbeddedDocuments()` emits `size:*` after it, when the effects of the initial phase are on, so the tag has the size of a Form.
2. **`prepareDerivedData()` start → `_populateDerivedTags()`**: emits the bulk of the vocabulary: `self:bloodied | dying | lastStand | concentrating`, `self:fullHp`, `target:bloodied | concentrating`, `self:<condition>` / `target:<condition>` for every other condition, `enemiesAdjacent:*`, `spacesMovedThisTurn:*` (combatants in a started combat with Movement Tracking on), character `class:* / ancestry:* / background:* / level:* / armor:* / self:shield | noShield / proficiency:* / feature:*`, and pool state (`self:*ChargePool:*`, `self:pool:*` and the dice equivalents, see [Charge pool state tags](#charge-pool-state-tags)). The base actor runs `_prepareEarlyDerivedData()` first (characters compute `hp.max` there, folding in their `maxHpBonus` rules, see [Rules read outside the hook sweep](#rules-read-outside-the-hook-sweep)) so HP-derived tags are fresh, then populates tags *just before* `prePrepareData` hooks fire, so these tags are visible in **both** `prePrepareData` and `afterPrepareData`.
3. **Late in `prepareDerivedData()`** (after ability mods are finalized) — emits the character `<ability>:<mod>` tags. Ability mods can't exist earlier: `abilityBonus` rules contribute to them *during* `prePrepareData`, so these tags are visible **only in `afterPrepareData` and later hooks**.

A rule whose effect runs in `prePrepareData` therefore cannot gate on an `<ability>:<mod>` tag — the predicate would never match. This is enforced by guardrails rather than left silent: the Rules Builder's predicate editor shows a warning banner (instead of the match preview) when an early-phase rule references a key in `CONFIG.NIMBLE.LATE_PREDICATE_KEYS`, and rule construction emits a once-per-rule `console.warn` for the same condition. Whether a rule class is early-phase is introspected automatically via `NimbleBaseRule.appliesInPrePrepareData` (true when the class implements a `prePrepareData` method) — never add a no-op `prePrepareData` for documentation purposes, as it would falsely mark the rule early. A rule read outside the hook sweep overrides the getter instead (see below).

#### Rules read outside the hook sweep

A few values are needed before the `prePrepareData` sweep runs, so the actor reads those rules directly instead of letting them push. `maxHpBonus` is the case to copy: it exposes `resolvedBonus()`, and `character.ts#_prepareHitPoints` sums every `maxHpBonus` rule on the actor straight into `hp.max`. It has to work this way because `hp.max` feeds `_populateDerivedTags()`, which runs ahead of the sweep — a `prePrepareData` hook would land too late.

Two consequences for a rule in this position:

- It must override `static get appliesInPrePrepareData()` to `true`. The automatic introspection looks for a `prePrepareData` method and would otherwise miss it, silently dropping the late-predicate guardrails for a rule that evaluates its predicate *earlier* than any early-phase rule.
- Those shared guardrails are not enough on their own. `CONFIG.NIMBLE.LATE_PREDICATE_KEYS` holds the ability-score keys alone, so a predicate on `class:*`, `level:*` or `self:bloodied` draws no warning from them, even though a rule read this early cannot see those tags either. `maxHpBonus` closes the gap with an `afterPrepareData` hook that re-tests its predicate once the domain is complete and warns when the answer flipped: a predicate that passes then but failed during the early pass is one that contributed nothing. Comparing the two answers is more accurate than warning on a list of tag prefixes, which cannot tell the actor's `class:` tag apart from the identical one a feature item carries.
- The value must stay derived. Writing it into a stored field is what caused issue #499: the banked total never caught up with a level-up, and a blind add-on-create/subtract-on-delete pair cannot be reconciled afterwards. Note that `attributes.hp.bonus` is *not* that field — it is the player's manually-entered bonus, round-tripped through the Edit Hit Points dialog, so folding a rule total into it would be written back to source on the next save.

#### Tags on all actors

| Tag | Source | When |
|-----|--------|------|
| `size:<category>` | `sizeCategory` attribute, with the effects of the initial phase | Always |
| `disposition:<type>` | Token disposition | Always |
| `enemiesAdjacent:<count>` | Adjacency sync | In combat |
| `enemiesAdjacent:most` | Adjacency sync | Has most adjacent enemies |
| `alliesAdjacent:<count>` | Adjacency sync | In combat |
| `alliesAdjacent:most` | Adjacency sync | Has most adjacent allies |
| `spacesMovedThisTurn:<n>` | Token movement history | Combatant in a started combat, with Movement Tracking on. Emitted at `0` too, so in a started combat `{ "spacesMovedThisTurn": { "max": 0 } }` reads "has not moved this turn"; when the tag is absent (out of combat, tracking off) neither `min` nor `max` matches. Counts Regular Movement (a Free Move included) and Forced Movement; a Teleport or a Swap never counts. Resets when the actor's own turn begins. |
| `self:bloodied` | `actor.statuses` | Bloodied status active |
| `self:dying` | `actor.statuses` (dying) | PC/Hero at 0 HP with wounds remaining |
| `self:lastStand` | `actor.statuses` (lastStand) | Solo/Legendary monster phase change at 0 HP |
| `self:fullHp` | HP value/max | HP equals max |
| `self:concentrating` | `actor.statuses` | Concentration status active |
| `target:bloodied` | `actor.statuses` | Bloodied status active (for `targetCondition`) |
| `target:concentrating` | `actor.statuses` | Concentration status active (for `targetCondition`) |
| `self:<condition>` / `target:<condition>` | `actor.statuses` through `conditionTags()` (`src/documents/actor/base.svelte.ts`) | Each status that is a key of `CONFIG.NIMBLE.conditions`, plus the conditions `conditionCountsAs` lists for it. Bloodied and Concentration are left out: they keep the tags above |
| `self:pool:<id>` | Charge and dice pool flags | The pool has at least 1 charge or die |

#### Character-only tags

| Tag | Source | When |
|-----|--------|------|
| `level:<n>` | Class data | Always |
| `class:<identifier>` | Class items | Per class |
| `subclass:<identifier>` | Subclass items | Per subclass |
| `ancestry:<identifier>` | Ancestry item | If present |
| `background:<identifier>` | Background item | If present |
| `armor:equipped` / `armor:unarmored` | Equipment scan | Has armor with armorClass rules |
| `self:armor:none`, `target:armor:none` | Equipment scan | Hero with no equipped armor, or a monster with armor `none` |
| `self:armor:light\|medium\|heavy`, `target:armor:light\|medium\|heavy` | Monster data | Monsters only: hero armor items have no kind |
| `self:size:<size>`, `target:size:<size>` | Actor data | Per size category |
| `self:shield` / `self:noShield` | Equipment scan | Has shield item equipped |
| `proficiency:armor:<type>` | Proficiencies | Per armor proficiency |
| `proficiency:weapon:<type>` | Proficiencies | Per weapon proficiency |
| `proficiency:language:<type>` | Proficiencies | Per language |
| `self:<id>ChargePool:<n>` | Charge pool flags | Per charge pool; `<n>` is the current count |
| `self:no<Id>Charges` | Charge pool flags | Charge pool is empty |
| `self:<id>ChargesMax` | Charge pool flags | Charge pool is at its max |
| `feature:<identifier>` | Feature items | Per feature item; `item.identifier` falls back to the strict slug of the name |
| `<ability>:<mod>` | Ability scores | After ability mods computed (visible in `afterPrepareData` only) |

#### Actor type tags

| Tag | Actor type |
|-----|-----------|
| `solo-monster` | Solo Monster |
| `minion` | Minion |

### `targetCondition` on `damageBonus`

The `damageBonus` rule has an optional `targetCondition` field — a predicate evaluated against the **target's** domain at activation time (not the rule owner's domain). This enables bonuses that gate on target state:

```jsonc
// +@level damage when the target is bloodied
{
  "type": "damageBonus",
  "value": "@level",
  "delivery": "any",
  "source": "any",
  "targetCondition": { "$and": ["target:bloodied"] }
}

// +1d6 damage when the target is bloodied OR concentrating
{
  "type": "damageBonus",
  "value": "1d6",
  "delivery": "any",
  "source": "any",
  "targetCondition": { "$or": ["target:bloodied", "target:concentrating"] }
}
```

`targetCondition` is evaluated via `getTargetDomain()`, which returns only `target:*` tags. This prevents `self:*` tags from the target actor leaking into the evaluation.

When no target is selected, bonuses with `targetCondition` are excluded. Bonuses without `targetCondition` (or with `targetCondition: {}`) always apply regardless of target.

::: tip
`targetCondition` is only available on `damageBonus`. The rule types that use a roll on an attack (`reroll`, `changeDie`), `primaryDieBonus` and `defendOption` have `otherCreature` instead, see [The other creature: `ruleOtherCreatureMatches`](#the-other-creature-ruleothercreaturematches). Other rule types use the standard `predicate` field which evaluates against the rule owner's domain.
:::

### The other creature: `ruleOtherCreatureMatches`

`ruleOtherCreatureMatches(rule, raw, other)` (`src/models/rules/_otherCreatureMatches.ts`) is the one test for every "only when the other creature is" field. The rule's actor is the owner, and its item gives the item tags. It is used by `RollUseRule#offersUseOn` (`otherCreature`), `RollUseRule#cardHintFor` (`cardHintWhen`), `PrimaryDieBonusRule#bonusFor` (`otherCreature`) and `defendOptionsOf` (`otherCreature`, where the other creature is the attacker).

- An empty predicate passes. A set predicate fails when `other` is null or absent, for example an attack with no target.
- The domain is `buildTargetDomain(owner, other)`: the other creature's `target:*` tags (`getTargetDomain()`) plus the marks the owner put on it (`target:<flagKey>`).
- `target:distracted` also passes when an ally of the owner is adjacent to the other creature (`isDistractedByAdjacency` in `src/utils/combat/isDistractedByAdjacency.ts`). It is measured on the scene's tokens at that moment, only when the tag decides the test, and it is never put on the creature. `targetCondition` does not have it.
- The owner's domain and the item's domain are added without their `target:*` tags, so the owner's own target tags can not leak in. This is what lets one predicate mix the two sides, for example `{ "$or": ["target:distracted", "feature:supreme-execution"] }`.

Who the other creature is depends on the side (`otherCreature()` in `src/utils/reroll/rerollEntries.ts`): the one target for `roller` and `ally` (`soleTarget`: none with 2 or more targets, so a rule that tests it does not run), and the attacker for `target`. So a `target`-side rule still tests `target:` tags, here of the one who rolled. `primaryDieBonus` passes the sole target of the attack.

## Ending marks (`markTarget`)

A mark is an entry in the marking actor's toggled effects flag (`src/utils/actor/toggledEffects.ts`), with an optional marker ActiveEffect on the marked creature that carries `MARK_TARGET_ITEM_FLAG`. The marker has its own name, `statuses: [statusCondition]` and the marking item as `origin`. With an `effectId` (an item effect with `transfer: false`, see `itemEffectOf`), the marker also copies that effect's `img`, `changes`, `system.lastsUntil`, `system.escape` and `system.rules` (through `payloadFromEffect`). The marker is created with `createEmbeddedDocuments` (relayed to the GM by `applyMarkEffect`), not with `applyConditionToActor`, so the markers of two hunters can be on one creature.

A mark ends when the owner marks past capacity (eviction), and when its marker goes. With `endEarlier`, a new mark ends every earlier entry of that flag and the list keeps only the new one. A `maxTargets` of 0 on any enabled `markTarget` rule for the flag is unlimited, and then nothing is evicted, even when `endEarlier` is set. An `additionalMark` rule (`flagKey`, `within`) does not mark when its own item is used. After a mark whose rule has `endEarlier`, `MarkTargetRule` calls `AdditionalMarkRule.markAnotherAfter`, which asks for one other creature on that token's scene, within `within` spaces, that `isOut` (`src/utils/combat/isOut.ts`) does not rule out. Each button shows the distance and rings its token on hover (`tokenHoverIn`). Picking one appends it past the cap, without activating an item, so it spends no action and no charges, and stores the activation card's id as `cardId` on the entry. `Targets.svelte` lists such an entry under the card's targets with only the **Marked** toggle (`marksAddedOnCard`), so it is never a target of the card's damage or effects. Picking none, or having nobody in range, leaves only the new mark. **`endMarkOfRemovedMarker(effect)`** in `src/utils/actor/markLifecycle.ts`: `registerMarkLifecycleHooks()` (called from `src/nimble.ts`) listens on `deleteActiveEffect`, on the active GM only. When the deleted effect has `MARK_TARGET_ITEM_FLAG`, it finds the marking item and its actor, and takes the marked creature's `actorUuid` out of the flag list of each `markTarget` rule on that item. This covers a marker that someone deletes and a marker that a moment of its Lasts Until ends. A mark that is already gone changes nothing. Combat end does nothing special to marks.

Only a GM or the owner of the marked creature can delete the marker effect. The token HUD status toggle uses the static status `_id`, so it does not delete the marker effects and does not end the mark.

## Held Changes (`heldRoll`, `countAsMarked`, `poolEmptyEffect`, `dieResultEffect`)

A Held Change is an Active Effect with a `heldRoll` rule (`worksOnItems = false`). The rule names the change (`heldKind`), its amount (`value`), which roll uses it (`whichRoll`: the holder's attacks or the attacks on the holder), and whether that roll ends the effect (`usedUp`). `meleeOnly`, `rangedOnly` and `fromSourceOnly` narrow which attack uses it (a change with both `meleeOnly` and `rangedOnly` counts as melee only, and the form shows the two only for the kinds an attack uses); the source is the creature of the effect's `origin`. The effect's Lasts Until ends it in time. The rule does nothing in data preparation: the attack code reads it through `src/utils/heldChange/heldChange.ts` (`heldChangesOn`, reading the prepared rules so the predicate counts) and spends it through `attackHeldPlan.ts`. Code that holds a change (Assess, Demand Control, `holdOnTarget`, Keep the Amount) builds the same effect with `heldChangeEffect`.

The `extraDamage` kind adds one damage part of `formula` and `damageType` to the attack that uses it. `attackHeldPlanOf` collects it only when the caller passes `extraDamage: true` (the item activation and the Unarmed Strike; the minion group attack does not), and `rollExtraDamage` rolls each part as its own `createBonusDamageNode` node with a `hit` outcome, so a miss deals none of it. The attack spends it, hit or miss. `payloadFromEffect` replaces every `@` reference of an `extraDamage` formula with the roll data of the creature that applied the effect, so the holder rolls the source's numbers (for example `1d@pools.judgment.faces`).

`countAsMarked` gives every creature the `target:<flagKey>` tag for the owner's attacks of one delivery. `buildTargetDomain` (conditional bonuses) and `recoveryDomainOf` (charge recoveries) read it through `countedMarkTags`.

`poolEmptyEffect` (`worksOnEffects = false`) puts the item's first effect with `transfer: false` on the owner, on the owner's own turn, while a charge pool is empty. `src/hooks/poolEmptyEffects.ts` checks on the active GM at turn start and when the actor or one of its items changes; checks for one actor run in turn. `applyRuleEffects` stops it.

`dieResultEffect` (`worksOnEffects = false`) puts the item's first effect with `transfer: false` on each target of an activation card (`feature`, `spell`, `object`) of the same actor, when the card does not miss and its Primary Die rolled `atLeast` or more. `itemIdentifier` names the used item; blank means the rule's own item. With `notOnAllies`, a target token on the same side as the user's token (`areAllies`, the same disposition that is not neutral or secret) gets nothing; the user's token is the card speaker's token, else the actor's prototype token. The face is the one before any Primary Die bonus (`options.primaryDieBaseResult`, else `primaryDieValue`) of the card's `DamageRoll`, so a healing roll never counts. `src/hooks/dieResultEffects.ts` runs on `createChatMessage` and `updateChatMessage`, on the client of the card's author (the active GM when the author is away). A card that waits for Keep a Result is read when the result is kept. Each card is read once: the card flag `dieResultRead` marks it. It applies through `applyEffectToActor`, so the active GM applies the effect to a target the user does not own. An equal Lasts Until keeps the effect that is there. A later Reroll or Change a Die on a read card does not apply or remove the effect. `applyRuleEffects` stops it.

## Free Spell Cost (`freeSpellCost`)

`freeSpellCost` (`worksOnItems = false`) lives on an effect. While the effect changes its holder, a class spell cost paid from a charge pool resolves to 0: `createSpellCostResolver` (`src/utils/spell/spellCost.ts`) reads the holder's prepared rules (`rulesOfType`) and asks `makesFree(poolIdentifier)`. A blank `poolIdentifier` matches every pool. With the cost at 0 there is no overdraw prompt or consequence, and `spendSpellCost` writes nothing. A mana cost, and a cantrip (no cost), do not change. As with the other costs, `applyRuleEffects` does not stop it. The rule never ends the effect itself: give the effect a Lasts Until such as `nextSpell` for the holder. That event fires from the `useItem` hook, after `_payForUse`, so the cast that uses the free cost is free and then ends the effect.

## States on effects: `tags`, `emptyPoolsAtEnd`, `changeEffect`, `useItemFree`

A state (raging, a stance) is an Active Effect that an item gives with an Apply Effect step. "On" means the creature has the enabled effect; ending it by hand is deleting it. What the state does while it lasts is rules on the effect; features that change a state from another item name that item by identifier (`item.identifier`: `system.identifier`, else the slug of the name).

- **`tags`** (items and effects): `prePrepareData()` adds each of `tags` to `actor.tags` while the rule is on its actor (an item on the actor, or an enabled effect that changes it) and its predicate passes. A rule that reads these tags in its own `prePrepareData()` needs a higher priority than the Tags rule (default 1).
- **`emptyPoolsAtEnd`** (`worksOnItems = false`): `src/hooks/emptyPoolsAtEnd.ts` empties the dice pools named in `pools` when the effect is deleted by any path (`deleteActiveEffect`, once, on the client of the user who deleted it, so no GM needs to be online). A replace (`CONDITION_REPLACED_OPTION`) is not an end, and an Undo of the end does not give the dice back. `poolsEmptiedAtEnd` (`src/utils/dicePool/poolsEmptiedAtEnd.ts`) finds each pool: the item-scope pool of the effect's origin item first, else the actor-scope pool. `poolsLostOnEnd(effect)` gives the labels of those pools that hold dice now, for a delete confirm.
- **`zeroHpAtEnd`** (`worksOnItems = false`, no fields): `src/utils/lastsUntil/zeroHpAtEnd.ts` drops the holder to 0 HP when the effect ends, on the active GM. `endHere` (`endEffects.ts`) deletes with `END_LINES_OPTION` and puts a `zeroHp` line after the ended lines on the same card; any other delete (by hand, a deleted origin item) goes through `dropToZeroOnDelete` from the `deleteActiveEffect` hook, on a card of its own. A replace is not an end; a holder at 0 HP gets no line. With rule automation off the line waits for a click (`actOnZeroHp`); Undo gives back `hpLost` with `undoDamageOption()`.
- **`changeEffect`** (`worksOnEffects = false`): `src/hooks/changeEffectOnCreate.ts` runs on `preCreateActiveEffect` (the creating client) for every path that makes an effect on an actor. When the effect's `origin` item has the rule's `itemIdentifier`, and the actor has a live rule for it (`changesEffectsOf`: enabled, on the actor, predicate passes), the event moments in `removeMoments` are taken out and an event moment (`who: 'holder'`, or `null` for `effectEnds`) is added for each id in `addMoments` that is not there. The changes of several rules add up. Effects already on the actor do not change.
- **`useItemFree`** (`worksOnEffects = false`): on each trigger in `triggers` (the shared list in `src/models/rules/_triggers.ts`), while the predicate passes, the actor uses the item with `itemIdentifier` through `useItemForFree` (`src/utils/actor/useItemForFree.ts`): `actor.activateItem(id, { fastForward: true, free })`. The active GM makes the use; another client asks it with the `useItemForFree` query. `onKill`, `onWound`, `onDying`, `onTurnStart` and `onTurnEnd` come only on the active GM (see Rule events). An attack card gives one use for each rule and trigger, though it reaches the rule once for each target. Rule automation gates it. With `againstQuarry`, the `onCrit` trigger fires only when a struck creature is the owner's quarry (`getToggledTargetTags` includes `target:quarry`). Other triggers ignore the field. The owner's weapon and a companion attack made as the owner's feature both count, because both have this actor as `sourceActor`.

### The two parts of an item use

An item's `activate()` is `prepareUse()` and then `finish()` of the use it gives. An actor's `activateItem()` does the same with `prepareItemUse()`, which also has the hero's turn.

- **First part:** every refusal and choice, then the `preUseItem` hook, then the check of the costs, which also asks to go beyond what the creature has. It changes nothing, so to drop a use, do not finish it. The hook comes before the rolls, so its context has no `rolls`, `isCritical` or `isMiss`.
- **Second part:** the rolls, then the costs, then the card and `useItem`. The rolls come first, as they read the creature before its costs are spent. Their targets come from the first part, after the window. The card reads its targets when it is posted. The costs, with the charges, are checked again after the rolls, as the creature can change between the two parts. A question that had a yes is asked again only when what it asks changed. A hero spends its actions and counts the attack here.

A spell scroll can be dropped only until its prompt. Its Arcana check is rolled in the first part and posted in the second. The cast, with its own window, is in the second part.

### Free uses

`ItemActivationManager.ActivationOptions.free` is `{ of: ('action' | 'uses' | 'mana')[], reason }`; `manager.free` always adds `action`. The character's `activateItem` spends no action and asks no confirm for a free use. `uses`: the `preUseItem` and `useItem` hook context has `free`, and the charge system checks and spends no charge consumer (`freeOfUses`); recoveries on use still run. `mana`: a mana spell cost resolves to `{ type: 'none' }` and the upcast does not enforce mana. The card stores `reason` in `flags.<system>.freeUseReason`, and the feature, spell and object cards show it (`FreeUseLine.svelte`).

### The `inactiveRound` moment

"A round passes with no attack and no new use." `noteActivity` (`src/utils/lastsUntil/inactiveRound.ts`) runs where an `attack` event or an item use fires (`lastsUntilEvents.ts`), on that client. It writes `flags.nimble.lastActivity` (`{ combatId, round }`) on each effect of the holder with this moment: an attack counts for every such effect, an item use only for the effects whose `origin` is that item. At the end of the holder's turn (`nimbleCombatTurnEnd`, active GM, `lastsUntilHooks.ts`), an effect ends through `endEffects` when it has no activity in that round of that combat and did not start in that round. A rewind of the round is not tracked.

### Adding to a reroll from another feature: `modifyReroll`

A `modifyReroll` rule adds to a `reroll` rule on the **same actor**, matched by `rerollIdentifier` against the reroll rule's `identifier`. It has no hooks: the card's reroll code (`src/documents/chatMessage/cardRerolls.ts`) scans the reroll owner's items for enabled `modifyReroll` rules whose `appliesTo()` passes (`modifyRerollRules` in `src/utils/reroll/modifyReroll.ts`).

- **Roll changes** (`rollModeChange`, `extraDamage`) count once per card. Each has a key (`<item uuid>#<rule id>:<kind>`); the card stores the applied ones in `system.rollChanges`, and the reroll record lists those of that use in `changes`. `rollModeChange` adds to the reroll's own roll mode. On a one-die reroll it rolls that die two times and keeps the higher or lower (`rerollOneDie`), and the record keeps the other result in `dropped`. `extraDamage` is attacks only: it is rolled when the reroll is used and folded into the primary damage roll as a flavoured bonus named by the item, when the result stands (at once, or on whichever result a player keeps). The damage card target folds every extra damage roll change of the card in again on each later reroll, the way it carries folded pool spends.
- **Cannot fail** (`cannotFail`) comes with each clicked use (`cannotFailModifier`). On a check, the place step adds a `succeed` `ResultChange` named by the modifier's item, with nothing in `paid`, and there is no keep chooser. On an attack, the new roll has `canMiss: false` (`cannotMissOptions`), the record has `cannotMissBy`, and the next reroll restores `canMiss` (`withoutCannotMiss`). Automatic rerolls do not read it.
- **Creature gains** (`actionsForRoller`, `tempHp`, `tempHpWithin`) come with each use, on the GM client, after the new roll is on the card or waits for a keep (`src/documents/chatMessage/rerollUseGrants.ts`, pure part in `src/utils/reroll/rerollGrants.ts`). Temp HP goes to allies of the one who rolled (`countsAsAlly`: two player characters always, else disposition; hidden tokens out) within `tempHpWithin` spaces of the owner's token, the owner left out. No token for the owner, or for the one who rolled, means no temp HP. Actions go to the one who rolled through `requestCombatantActionDelta`, only for a character combatant in a started combat. The record keeps what each creature got in `grants`; with the `applyRuleEffects` toggle off, the list is kept with `applied: false` and nothing is written.

### Worked example: Rage

The Rage item gives its "Raging" effect (`transfer: false`) with an Apply Effect step (recipient: the creature that uses it). The effect carries the state's rules; the damage bonus stays on the item and reads the tag. Other "while raging" features (Intensifying Fury, etc.) live on their own items and predicate on `self:raging`:

```jsonc
// rules on the Raging effect
[
  { "type": "tags", "tags": ["self:raging"] },
  { "type": "emptyPoolsAtEnd", "pools": ["fury"] }
]
// a rule on the Rage item
[
  {
    "type": "damageBonus",
    "value": "@level",
    "delivery": "melee",
    "source": "weapon",
    "predicate": { "self": "raging" }
  }
]
```

A later feature changes the state from its own item: `{ "type": "changeEffect", "itemIdentifier": "rage", "removeMoments": ["zeroHp"] }`, or uses Rage by itself: `{ "type": "useItemFree", "itemIdentifier": "rage", "triggers": ["onCritReceived", "onMiss"] }`.

### Priority note

`tags.prePrepareData()` adds tags during the `prePrepareData` pass. The default priority is `1` (the base default), and rules run from the lowest priority up. Bonus-style rules that read the tag in `afterPrepareData` (the common case: `damageBonus`, `damageReduction`, etc.) always see the tags because `afterPrepareData` runs after every rule's `prePrepareData`. If another rule also runs in `prePrepareData` and predicates on the tag, give it a higher priority than the Tags rule, so the tag is in place when it tests its predicate.

## Roll modes: default vs. situational

Two different kinds of rule adjust a d20 roll mode, and the difference is *when the adjustment is decided*.

**Default roll modes** are baked into the actor's stored roll mode and apply to every roll of that kind:

| Rule | Where the value lands | Resolved by |
| --- | --- | --- |
| `skillRollMode` | `system.skills.<key>.defaultRollMode` | `afterPrepareData`, every data-prep cycle |
| `initiativeRollMode` | `system.attributes.initiative.defaultRollMode` | `afterPrepareData`, every data-prep cycle |
| `savingThrowRollMode` | `system.savingThrows.<key>.defaultRollMode` | Character creation and the "Reset to Class Defaults" button only |

`savingThrowRollMode` is the odd one out: saving throw roll modes are user-configurable and persisted, so the rule has **no data-prep hook**. A pack edit alone therefore never reaches an existing character, which is why changes to it ship with a migration (see `Migration022CelestialSavingThrow`).

**Situational roll modes** (`situationalRollMode`) are offered rather than applied. The rule stores nothing on the actor; `CheckRollDialog` calls `getSituationalRollModeOptions` (`src/view/dialogs/CheckRollDialog.utils.ts`) to list the rules whose predicate passes and whose `checkType` and target key match the roll being configured, renders one checkbox each, and folds the checked values into that roll's roll mode only. Because nothing is persisted, the rule needs no lifecycle hook at all, and adding one would defeat its purpose.

Which to reach for:

- The condition is something the system can see (bloodied, unarmored, a toggle being on, a pool being empty): use a default roll mode rule with a `predicate`. It re-resolves every data-prep cycle, so it turns itself on and off.
- The condition is something only the table knows (what a save is against, what a skill check is being used for): use `situationalRollMode` and put the description in the rule's `label`, which is what the checkbox shows. The `predicate` still gates whether the option is offered, so the two compose.
- The roll is an attack: neither applies. Attacks are configured in the item activation dialog, where `conditionalBonus` offers a per-attack choice of advantage or bonus damage. A `damageFormulaChoice` rule puts a tick in that same window that replaces one dice term of the attack's damage when the attack uses a named item. The tick starts off. The rule never opens the window by itself: when the item skips the window, the attack rolls the item's own damage.

Each option renders with the granting item's own image, so no icon has to be authored on the rule or kept in sync with the item. Checking an option moves the roll mode slider itself, so the slider always shows the roll that will be made; the dialog records the adjustment it actually applied, since clamping at the slider's ends can swallow part of it and unchecking has to give back exactly what checking took. The GM's "hide roll" toggle sits beside the roll formula at the bottom of the dialog, well away from the situational options.

A rule offering a zero adjustment is skipped, since its checkbox would do nothing. Option keys are `${itemUuid}:${ruleId}`, because rule ids are only unique within an item and two copies of the same item would otherwise collapse into one checkbox.

## RulesManager API

`RulesManager` extends `Map<string, NimbleBaseRule>`:

- `addRule(data, options?)` / `updateRule(id, data)` / `deleteRule(id)` — CRUD.
- `hasRuleOfType(type)` / `getRuleOfType(type)` — query by type.
- `disableAllRules()` / `enableAllRules()` — bulk toggle.

## Creating a New Rule Type

1. Create `src/models/rules/yourRule.ts` extending `NimbleBaseRule`.
2. Define a local `schema()` function returning type-specific Foundry data fields.
3. Override `defineSchema()` merging `NimbleBaseRule.defineSchema()` with your schema.
4. Implement lifecycle hooks (most commonly `prePrepareData()`).
5. Register in `src/config/registerRulesConfig.ts` — add to both `ruleTypes` and `ruleDataModels`.
6. Add the i18n label key to `en.json` (under `NIMBLE.ruleTypes.<key>`).
7. Add a description i18n key under `NIMBLE.rules.<key>.description` for the builder UI, with field labels and hints under `NIMBLE.rules.<key>.<field>`.
8. Make the rule renderable in the **Rules Builder** — see [below](#rules-builder-integration).
9. Keep the rule **generic** — it should be reusable across any item type.
10. Add a test in the `__tests__` folder (`src/models/rules/__tests__/yourRule.test.ts`). Mock actor/item, instantiate the rule directly, and verify the lifecycle hook mutates actor data correctly. See `speedBonus.test.ts` for the pattern.
11. The user documentation's rule reference is generated automatically from your schema (`pnpm docs:generate`), so labels, hints, and choices must be user-comprehensible. Optionally add a hand-written worked example at `docs/documentation/reference/_partials/<key>.md` (no headings; start with `**Example: <item name>.**` followed by a `- **Field** → \`value\`` list) — it is inlined under your rule's entry.

### Minimal class skeleton

```typescript
class AbilityBonusRule extends NimbleBaseRule<AbilityBonusRule.Schema> {
  static override group = 'bonuses';
  static override description = 'NIMBLE.rules.abilityBonus.description';

  static override defineSchema(): AbilityBonusRule.Schema {
    return { ...NimbleBaseRule.defineSchema(), ...schema() };
  }

  prePrepareData(): void {
    if (!this.isOnActor) return;
    const actor = this.actor as NimbleCharacter;
    const value = this.resolveFormula(this.value);
    for (const ability of this.abilities) {
      const baseBonus = actor.system.abilities[ability]?.bonus ?? 0;
      foundry.utils.setProperty(actor.system, `abilities.${ability}.bonus`, baseBonus + value);
    }
  }
}
```

## Rules for one item use

- `keepAmount`: a row on a card with a hit, 1/turn. It holds the damage total for the next attack this turn: any damage that is not an area, also one with only a save. No row outside combat.
- `optionWindow`: the window with the options of `optionSet`, for the hero to choose from. The option sets and their options are in `src/utils/demandControl/optionSets.ts`; the only one is the Control Table (`CONTROL_OPTION_SET`). Code reads the options through `windowOptions()` (`src/utils/demandControl/demandControl.ts`), which gives none to an actor with no such rule. Old chat cards store the row effect as `choiceTable`; `migrateIncomingReactions` reads it as `optionWindow`.
- `damageMultiplier`: a tick in the roll window of this item that multiplies its damage. The tick starts off, and a roll with no window does not use it. The node keeps the number, so a reroll keeps it. The label says when it applies, and the system checks nothing.
- `holdOnTarget`: a use that does not miss puts a Held Change on each target, as `heldKind` says: `mustAttackOther` is a line on the next attack of the target, and `vulnerableOnce` lasts for the next damage of `damageType` (with no type, nothing is held). Nothing is held outside combat. A new roll that turns the hit into a miss takes the holds back, and a new hit gives them.
- `critBack`: after the damage of this item is applied, the GM gets a card for each creature that lives. The chosen attack is free, targets the owner and is a crit. With Feature Effects off, nothing happens.
- `defendOption`: something a hero can do with a Defend, read by the Defend window when it opens (`src/utils/defend/`). `way` picks a tick with a Defend, a free Defend row, a second Defend each round, or a card button when an ally within `range` Defends. The Defend record on the card keeps the outcome, the extra armor, what each option paid (Undo gives it back), the reminder lines, and the name of each `attackerEffectId` effect. On the GM, a copy of that item effect (`transfer: false`) goes on the attacker through `applyEffectHere`, with the item as source; Undo does not remove it. `wholeRound` makes a Timed Effect on the hero (flag `roundDefend`, Lasts Until the start of the holder's next turn) that `wholeRoundDefendOf` reads; Undo deletes it by `recordId`. `attackFormula` offers that damage against the attacker when the option is taken with a Defend (empty offers none; an Interpose alone offers none). The player may decline. Declining skips the attack and the Defend still resolves. The roll is a feature card that targets the attacker; the GM applies it from the card like any attack, and the attacker's armor applies.
- `freeAssess`: a use of this item opens Assess, free and with advantage. It spends a charge from `chargePoolIdentifier` when the pool has one; with none, it costs nothing. 1/round is reported, not blocked.
- `hitCondition`: when the damage of this item is applied, `condition` goes on each creature hit (`recipient: target`) or on the attacker (`self`), on any hit or only a crit (`when`). On the attacker, it also stores the creature that was hit. With Feature Effects off, the GM applies the condition.

## Rules Builder Integration

The rules-builder UI (`src/view/rulesBuilder/`) auto-generates a card per rule from `defineSchema()`. There is **no per-rule UI code** — every rule is rendered by `SchemaFieldRenderer.svelte` reading the schema metadata. To make your rule first-class in the builder:

### Class-level metadata (required)

```typescript
class YourRule extends NimbleBaseRule<YourRule.Schema> {
  static override group = 'bonuses';
  static override description = 'NIMBLE.rules.yourRule.description';
  // ...
}
```

- `static group` — bucket in the rule-type picker. Existing groups: `'bonuses'`, `'grants'`, `'triggers'`, `'resources'`, `'flavor'`. Defaulting to `'unsorted'` triggers a dev-mode warning.
- `static description` — i18n key shown in the card's help tooltip and the picker's grid. Add the string to `en.json` under `NIMBLE.rules.<key>.description`.

### Per-field metadata (required)

Every field a user edits **must** carry:

- **`label:`** — display label. Without it, `RuleCard` auto-generates an English-only label from the camelCase property name and warns once per `(rule.type, field)` in dev. Localized labels are required for shipping.
- **`hint:`** — short help text shown below the input. Optional but strongly recommended for any non-obvious field.

Every `NumberField` of a rule (except `priority`) is also a number that a spell's upcast step `raiseEffectRule` can raise on the effect of an Apply Effect node. So is every `StringField` with the `formula` or `diceFormula` widget that the rule's `showWhen` shows. `effectRuleNumbers` (`src/utils/spell/`) reads the rule class schema for the scaling editor, and shows the field's `label` and its `kind` (`number` or `formula`). At cast, `applyUpcastDeltas` writes `ruleRaises` on the node: `{ ruleId, field, amount }` for a number field, `{ ruleId, field, amount: 0, formula, steps }` for a formula field. `payloadFromEffect` adds each amount to the copy's rule when the field holds a finite number, and adds the formula once for each step to a formula field (`@key` with 2 steps on `@key` is `@key + @key + @key`). This happens before the rule formulas are resolved, so an `@` reference in the added formula reads the user of the item, as the base value does.

### Widget hints (when type alone isn't enough)

Foundry's data-field types map automatically to widgets, but some fields need a hint via the `withWidget()` helper:

```typescript
import { withWidget } from './_widgetOption.js';

value: new fields.StringField(
  withWidget({
    required: true,
    nullable: false,
    initial: '@level',
    label: 'Bonus',
    hint: 'Flat (5), formula (@level), or dice (1d6+2).',
    widget: 'formula',
  }),
),
```

The closed widget catalog is **`formula | diceFormula | documentUuid | predicate | templateString | richText | dicePoolPicker | chargePoolPicker | itemEffectPicker | chips | itemRefs | inlineFields | hidden`**. `inlineFields` puts the fields of a `SchemaField` in one row. `withWidget()` validates the hint in dev and warns on typos.

For `widget: 'documentUuid'`, set `documentTypes: ['Item.spell']` (or `['Item']`, `['Actor']`) to gate accepted drops.

### Conditional widgets

When the right input depends on a sibling field, pass a function instead of a hint. It receives the same data object as `showWhen`:

```typescript
poolIdentifier: new fields.StringField(
  withWidget({
    required: true,
    label: 'Pool',
    widget: (data) => (data.poolType === 'charge' ? 'chargePoolPicker' : 'dicePoolPicker'),
  }),
),
```

The resolved value must still be in the catalog — `withWidget()` cannot check a resolver's return value, so `<SchemaFieldRenderer>` warns at render time if it isn't. `'hidden'` works here too, giving conditional visibility that depends on which widget applies.

Write the fallback branch to match the sibling field's `initial` value: the generated reference docs resolve the function against schema initials, so that branch is what gets documented (the field's description then notes that the input varies).

### Conditional fields with `showWhen`

Hide a field based on the current rule's data:

```typescript
count: new fields.NumberField({
  required: false,
  nullable: true,
  label: 'How many to choose',
  showWhen: (data) => data.mode !== 'auto',
} as unknown as never),
```

::: tip Type cast quirk
SchemaField/ArrayField options don't accept `showWhen` through `withWidget()`'s leaf-only generic, so use a raw `as unknown as never` cast at the option-object site. See `grantSpells.ts` for a live example.
:::

### Default field-type rendering

| Schema construct | UI |
|---|---|
| `BooleanField` | checkbox |
| `NumberField` | number input (respects `min`/`max`/`step`/`integer`) |
| `StringField` (no `choices`) | text input |
| `StringField` (with `choices`) | `<select>` (string[] or `Record<key, label>`; functions evaluated each render) |
| `HTMLField` | rich-text editor |
| `PredicateField` | predicate builder |
| `ArrayField<StringField>` (with `choices`) | tag group |
| `ArrayField<StringField>` (no `choices`) | add/remove string list |
| `ArrayField<NumberField>` | add/remove number list |
| `ArrayField<SchemaField>` | fieldset list (recursive render) |
| `SchemaField` | nested fieldset |
| anything else | inline-error block + console warn |

Adding a new `ArrayField<X>` element type requires extending `SchemaFieldRenderer.svelte` — the dispatch is intentionally closed.

### Envelope fields (rendered by RuleCard, not as schema fields)

`id`, `type`, `disabled`, `identifier`, `label`, `priority`, `predicate`, `suppressActivationCard` are surfaced by the rule card itself (header, advanced section). Don't add `label:` / `hint:` / `widget:` to them — they're filtered out of the per-field render. The list lives in three places that must stay in sync: this section, `FIXED_FIELDS` in `RuleCardState.svelte.ts`, and `BASE_RULE_FIELDS` in `scripts/docs/generateReference.gen.ts`.

`suppressActivationCard` is a tri-state (`auto` / `always` / `never`) select in the advanced section. `always` and `never` force the resolution of `suppressesActivationCard()`; `auto` (the default) defers to the rule class's `_autoSuppressesActivationCard()` — `false` on the base class, overridden by `diceConsumer` for manual spend flows. Subclasses override the protected `_auto` hook, never the public method. Each rule resolves independently and the item suppresses the card when any enabled rule resolves `true`; a rule set to `never` only stops that rule from suppressing, it does not veto others. The item-side guard is unchanged: a card that carries rolls or effect nodes is never suppressed.

The `auto` branch only fires when its replacement flow is guaranteed to run: either the rule automation setting ("Apply Conditions and Effects from Rules") is enabled, or the rule class declares `onItemActivated` in its static `alwaysDispatchedEvents` list, which marks lifecycle methods the dispatcher must deliver even with rule automation off because they are core plumbing with no manual fallback. The item passes the setting state to `suppressesActivationCard({ automationEnabled })`. `always` has no replacement flow to wait on, so it suppresses regardless of the setting.

### Coverage test

`src/view/rulesBuilder/components/__tests__/RuleCard.allRules.test.ts` instantiates every registered rule type with default values and fails on any inline-error block or "no widget" warning. It runs automatically — your new rule is covered as soon as it's registered.

## Pool storage vs. pool consumption

Both pool kinds (`dicePool`, `chargePool`) are **pure storage rules** — they declare the pool (max, dieSize, initial state, refill/recovery triggers) but say nothing about how the pool is *spent*. Spending is the job of a paired consumer rule on the same item.

| Pool type | Storage rule | Consumer rule | Consumption modes |
|---|---|---|---|
| Charges (scalar count) | `chargePool` | `chargeConsumer` | spend on activation (cost formula) |
| Rolled dice (face array) | `dicePool` | `diceConsumer` | `manual` (dialog spend) / `autoBonus` (auto-add to qualifying attacks, no consume) |

A `dicePool` rule with no paired `diceConsumer` defaults to `manual` spending — the dialog prompts the player at activation time. To make a pool snowball as a damage bonus (Berserker Fury Dice), add a sibling `diceConsumer` with `mode: 'autoBonus'` and the desired `bonusOnAttackDelivery` filter (`'melee'`, `'ranged'`, `'any'`, or `null`).

Multiple `diceConsumer` rules can target the same pool — e.g. an `autoBonus` consumer for outgoing damage and a `manual` consumer that a reaction effect spends from. This is how features like Berserker's "That all you got?!" reaction share the Fury Dice pool with the auto-bonus damage path.

### Recovery fields

A recovery entry has `trigger`, `mode` and `value`, and can also set:

- `predicate`: reads the use, with `target:<mark>` for a mark on the target and `attack:melee` or `attack:ranged` for how it attacked. `onHit`, `onCriticalHit` and `onMarkedDeath` have it.
- `notWhenSpent`: a use that spent from this pool gains nothing.
- `needsFeatureEffects`: gains nothing with Feature Effects off.

`onWound` runs once for each Wound of one update, and once for each Wound a pending-Wound rule stops. `onMarkedDeath` runs for each hero who marked the creature, also on an attack of an ally.

`hideMax` on the pool shows the count alone, for a pool the book gives no cap. `max` stays as the limit.

### Temporary charges

A recovery entry (on `chargePool.recoveries` or `modifyPool.addRefills`) can set `temporary: true`. An `add` with it raises the pool's `temporary` count by what was really added (the add is still clamped to the max). `temporary` is part of the stored pool state and never above `current`. `persistChargePoolMap` spends temporary charges first: when a write lowers `current`, it lowers `temporary` by the same amount first, so every spend path gets the rule without knowing it. `applyEncounterRecovery(actor, 'encounterEnd')` takes the remaining temporary charges away before the pool's own `encounterEnd` recoveries.

The `onInitiativeRolled` trigger runs once per actor per combat: `initiativeTrigger.ts` stores the combat id on the actor (`flags.<system>.initiativeRecoveryCombat`) and ignores a later Initiative roll in that combat. At `combatStart`, on the client that starts the combat, it also refills each character combatant that has an Initiative (typed by hand) and is not marked yet. The mark is written before the refill and cleared when the refill fails.

The `onAnyTurnStart` trigger runs on the active GM at `nimbleCombatTurnStart`, for every character in the combat (once per actor), whoever's turn it is. On a character's own turn it runs before `onTurnStart`, and the two run one after the other, because `persistChargePoolMap` writes every pool of an item. The `onRoundStart` trigger runs on the active GM at `nimbleCombatRoundStart`, for every character in the combat. The turn-start refills of the first turn wait for it.

### Charge pool state tags

`_populateDerivedTags()` publishes the live state of every charge pool as domain tags (`src/utils/chargePool/chargePoolTags.ts`), the charge counterpart of the dice pool tags emitted alongside them. For a pool with identifier `<id>`:

| Tag | When |
|---|---|
| `self:<id>ChargePool:<n>` | Always; `<n>` is the current count |
| `self:no<Id>Charges` | Current count is zero (`<Id>` is the identifier with its first character upper-cased, so a hyphenated identifier keeps its hyphens) |
| `self:<id>ChargesMax` | Current count equals the pool max (max above zero) |
| `self:pool:<id>` | Current count is 1 or more. The dice pool tags emit the same tag for a pool with 1 or more dice |

State is read straight out of flag storage, so actor-scoped and item-scoped pools are both covered; the `actor:` prefix on an actor-scoped storage key is stripped from the tag name. A predicate tests the count with a binary op on the full tag key, e.g. `{ "self:<id>ChargePool": { "min": 1 } }` for "the pool still holds a charge".

**Namespace pool identifiers per feature.** The tag key is built from the identifier alone, not from the item, so two item-scoped pools on the same actor sharing an identifier publish two values under one key. A binary op like `min` requires *every* matched value to pass, so an unrelated empty `uses` pool on another item falsifies a predicate meant for this item's `uses` pool. Give each pool an identifier that names its feature (`ember-uses`, not `uses`) and the collision cannot arise.

Because the tags are produced at data preparation, they are a snapshot of the state *before* the activation currently being dispatched spends anything: the charge write happens in an awaited continuation after the use resolves, while rules are filtered synchronously during the dispatch. A rule gated on "the pool still holds a charge" therefore fires on the very use that empties the pool, and not on the next one. That is deliberate, and it is what makes the pattern below express "the first time each encounter".

### Optional riders gated on a charge pool

A `chargeConsumer` whose pool cannot pay the cost blocks the whole activation: validation runs on `preUseItem` and vetoes the use. That is correct for an ability that cannot be used at all without the resource, and wrong for "the first time each encounter you do X, also do Y", where X has to keep working once Y is spent.

Consumers therefore honour their own predicate. A consumer that does not apply is skipped during enumeration, before validation, so it neither blocks the activation nor spends anything. The rider is then three pieces on the same item:

1. a `chargePool` with `max: 1` and a `recoveries` entry on the `encounterStart` trigger,
2. a `chargeConsumer` for that pool, predicated on the pool holding a charge, so it stops gating the activation once the charge is gone,
3. each rider rule (the "also do Y" part) carrying that same predicate.

```jsonc
// On the pool's own consumer and on every rider rule:
{ "self:emberChargePool": { "min": 1 } }
```

All three predicates read the same pre-spend snapshot during the triggering activation, so the rider resolves and the charge is consumed on that same use. On every later use in the encounter the pool reads zero, the consumer drops out instead of blocking, and the riders do not apply.

::: warning A pool predicate that can go false again discards the pool's charges
A `chargePool` rule also honours its own predicate, and a pool whose predicate does not hold is not merely hidden: it drops out of the pool definitions, and the next persist removes its stored state. Flipping the predicate back creates the pool afresh at its initial value.

That is harmless for a one-way gate such as a level threshold, which is what the pattern above uses. It silently refunds the pool on every flip if you gate one on something reversible (a toggle, a worn item, a condition). Predicate the pool's *consumer* and its rider rules instead, and leave the pool itself ungated, unless you actually want the reset.
:::

### Pool modifiers and refill gating

- **Refill predicates**: each `dicePool.refills` entry accepts an optional `predicate`, evaluated against the actor's live domain when the trigger fires (e.g. `{ "self": "raging" }` to gate a turn-start refill on an active toggle). Entries without a predicate always apply.
- **`modifyPool.addRefills`**: a modifier can contribute refill entries to the target pool without editing the base pool rule — the granting feature carries its own trigger. The modifier's rule-level predicate gates whether the entries are included at all; entry-level predicates are evaluated at trigger time (prefer these for state that flips mid-combat, since rule-level gating churns the stored pool definition).

  This works for **both pool types**: contributed entries become refills on a `dicePool` and recoveries on a `chargePool`, appended after the pool's own in each case, and their entry-level predicates are honoured on both. It is the only way to give a charge pool a new way to recover from another item, since a `chargePool.recoveries` entry takes no predicate of its own and cannot be declared cross-item.

  The field's **trigger choices are the union of both vocabularies**, because one rule type serves both pools, and the two do not match: `onAttacked` and `onCritReceived` exist only for dice pools, `onInitiativeRolled` only for charge pools. Modes need no union (the charge modes are a subset), which leaves `setIfEmpty` and `clear` offered on a charge pool that cannot perform them. Both subsystems **discard** a contributed entry whose trigger or mode they do not implement, so a mismatched pick contributes nothing rather than doing something else. The mode hint names the two modes a charge pool ignores; nothing warns about a mismatched trigger, so check the target pool's type when a contributed entry appears to do nothing.
- **`modifyPool.minFace`**: a minimum face value for dice rolled into the target pool. Rolls below the floor are raised to it at every roll point (refills, activation rolls, initial seeding); manual face edits stay unclamped. The highest floor among contributing modifiers wins.

- **`modifyConsumer`**: augments the effect formula of `diceConsumer` rules targeting a pool. Matching consumers' `effectFormula` gains `+ (appendFormula)`, with an optional `effectTypeFilter` to restrict the change to e.g. `damageReduction` spends. Applied at consumer enumeration time, so both the spend panel and its preview reflect the change.
- **`poolGainMessage`**: posts a chat reminder whenever the targeted dice pool gains dice. Refunded dice do not count as a gain. `formula` is resolved against actor data and interpolated into `message` via `{value}`.
- **Dice refill triggers wired to dispatchers**: `onAttacked` and `onCritReceived` (damage-application pipeline), `onTurnStart` / `onTurnEnd` (turn-boundary custom hooks, GM-side), and `encounterEnd`. Other declared triggers have no dispatcher yet.
- **`maximizeDie` pool node action**: an activation effect node that raises the lowest N faces of a dice pool to the die's maximum.

Activating an item with a manual consumer opens the pool's spend panel, opening the character sheet first if it is closed. Because the spend flow posts its own chat card, the item's default activation card is suppressed. The consumer rule lists `onItemActivated` in its static `alwaysDispatchedEvents`, so the spend flow runs and the card stays suppressed even when the rule automation toggle ("Apply Conditions and Effects from Rules") is off; the spend panel is the only way to spend pool dice, so it is core plumbing rather than optional automation. This automatic suppression is the consumer rule's `auto` behavior for the `suppressActivationCard` envelope field (see the envelope-fields section); set the field to `never` on the consumer to keep the card, or to `always` on any rule to silence a card-less activation outright.

A manual consumer's `effectType` controls what its effect roll produces. The default, `generic`, posts the rolled total to chat. `damageReduction` additionally banks the total on the actor as a one-shot incoming-damage reduction: the next time damage is applied to the actor, the banked amount is subtracted (after armor, alongside any `damageReduction` rule entries) and then cleared, even when it absorbs the damage entirely. This is how "That all you got?!" applies its reduction automatically: the player spends Fury Dice when attacked, and the GM's Apply Damage click consumes the banked amount.

`giveEffect` needs no `effectFormula` and rolls nothing. The spend panel caps the pick at the consumer's `cost`. `spendDicePool` first checks that the user targets at least one creature; with none it warns and spends nothing. Then the first `transfer: false` effect of the consumer's item goes on each target through `payloadFromEffect` and `applyEffectToActor` (the active GM applies it to a target the user does not own). Only when at least one target took it do the picked dice leave the pool, and a chat note names the spent dice and the creatures that got the effect; when each target keeps the effect it has (an equal Lasts Until), it warns and spends nothing. `payloadFromEffect` replaces the formula's `@` references with the source's roll data (`checkFormulaReferences` warns about one it has no value for, and that one becomes 0). `modifyConsumer` does not offer `giveEffect` as a filter, as there is no formula to add to.

The bank is stored as an Active Effect on the actor named for the pending amount ("Damage Reduction (8)"). Repeated spends accumulate onto the same effect. Deleting the effect drops the banked reduction; disabling it suspends it (a disabled bank neither applies nor gets consumed). Banks expire when the combat ends (`src/hooks/bankedDamageReductionExpiry.ts`, active-GM-gated, same end-of-combat dedup as the encounter-end dice trigger); banks created outside combat persist until consumed or removed. A bank is only consumed when the hit would otherwise deal damage — immunity or armor zeroing the hit leaves it in place.

### Card-side pool spends

A `diceConsumer` can set `cardOffer` (`hit` or `criticalHit`) to be offered on the attacker's own attack card instead of through the sheet's spend panel — for a spend that the rules tie to how the attack landed, such as Berserker's Death Blow ("after you deal damage from a crit"). The panel cannot see the attack's outcome, so a consumer that opts in has no sheet flow at all: `#providesSpendFlow()` returns false, and `getDicePoolConsumers` hides it unless asked with `{ includeCardOffers: true }`. It also hides the consumers of an item that is Unusable in a Form, unless asked with `{ includeUnusable: true }`, as a give-back of dice that were spent before the Form does.

Opting in additionally requires a manual spend that consumes dice for a `generic` effect on a character actor (`providesCardOffer()`), because the result lands on that card as damage.

The consumer's `damageType` picks how. Blank (the default) means the bonus deals whatever the attack deals, so `foldBonusIntoPrimaryDamage` adds it to the primary `DamageRoll` as a flavored numeric term, and `getDiceDamageTotal` counts it as dice. A set type cannot fold, because a `DamageNode` carries exactly one type, so `appendTypedBonusDamage` adds a second damage node beside the one it derives from, with its own plain `Roll`. Consequences worth knowing:

- Flat reduction and the banked one-shot reduction resolve once for the attack (see [Damage reduction](#damage-reduction-flat-half-resistance-and-immunity)), and the card applies as a whole, so a typed packet costs the GM no extra click. Resistance resolves per packet, which is the reasonable reading: the glossary says only "take half as much damage" and never addresses a mixed-type attack. Monster heavy armor also still halves per packet, which the books do contradict ("half the sum of the dice", GM Guide), so dice 7 plus bonus 3 rounds up twice to 6 rather than 5. Untouched here because halving runs before the per-type immunity and resistance steps, and the books say nothing about how a single halved dice pool would then split by type.
- The bonus roll is stamped with the card's `isCritical`, because `calculateArmorAdjustedDamage` returns a crit's total unhalved but sends a non-crit through heavy-armor halving. Without the stamp the same feature would deal two different amounts against heavy armor purely because of its damage type.
- It stays a plain `Roll`, never a `DamageRoll`: both the reroll resolvers and `foldBonusIntoPrimaryDamage` find their target by `class === 'DamageRoll'`.
- The packet is placed beside the damage it derives from, not always at the root, so `createBonusDamageNode` mirrors the outcome children of a new damage step (`damageShape.create`): a root node gets an `on.hit` child (without one `findNodesByContexts` never surfaces it, since it collects a bare root damage node only for disposition-targeted damage or on a miss), a node under `sharedRolls` gets both save outcomes, and a node hung directly under `on.failedSave` needs neither. Getting this wrong is how a spend on a saving-throw card would apply in full regardless of the save.
- `canCrit` / `canMiss` are set false to record that the amount already accounts for the outcome, but they are descriptive: only `ItemActivationManager` reads them, and only off the first damage node while building its `DamageRoll`.
- A reroll button resolved after the spend rewrites the card's outcome but leaves the packet's stamped `isCritical` alone, so against heavy armor it keeps ignoring armor on a card that no longer crits. Same unenforced ordering as the spend-versus-Apply-Damage case above.

The GM-side executor validates the type against `CONFIG.NIMBLE.damageTypes` and warns and aborts on anything else rather than falling back to the fold path, since an unvalidated string would flow into `matchesDamageType`, `actorIsImmuneToDamage`, `actorResistsDamage` and the rendered label. The empty sentinel is listed among the field's `choices` as well as being its `initial`, because the Rules Builder only renders a blank `<option>` for optional fields and an author who picked a type would otherwise have no way back.

`bonusOnAttackDelivery` narrows the offer to melee or ranged attacks, the same field and the same meaning it already carries for an `autoBonus` pool. The attack's delivery reaches the rule as an optional context threaded through `computeIncomingAttackPlan` into `collectPoolSpendCardOffers`; eligibility stays the rule's own call, and a filtered consumer asked without a context fails closed. An activation with no attack type has no delivery at all, so any filter excludes it, unless it is a monster attack with no area (see `deliveryOfAttack`).

The unarmed-strike handlers (`AttackActionPanel`, `OpportunityAttackPanel`, `activateHeroicActionMacro`) are a known gap in that symmetry. They post a card declaring `attackType: 'reach'`, so a card offer and the GM-side re-validation both read them as melee, but they build the synthetic item they hand `ItemActivationConfigDialog` without `activation.targets` and then read back only `rollMode` and the primary-die fields from the dialog's result. Auto-bonus pools, manual pool spends, charge spends, situational modifiers and conditional-bonus damage are all dropped there, filtered or not. Giving the synthetic item an attack type without first honouring `result.rollFormula` and consuming `result.consumedPoolDice` / `result.consumedChargePools` would make the dialog preview bonuses the posted roll does not contain, so the two have to move together.

The dice are picked on the spending player's client (`PoolSpendOfferDialog`), which reports the faces it displayed so the GM-side executor can reject a selection whose pool moved mid-dialog. Nothing enforces that the spend happens before the GM applies damage — the card keeps no applied-damage record — so a spend confirmed afterwards raises the total without adjusting HP already removed.

The GM-side executor re-derives its gates rather than trusting the stamped entry, since a crafted socket payload can replay an offer the client would have suppressed. Only `messageId`, `entryId` and the dice selection cross the socket; everything else is re-read. Three gates come from world rule data the attacker does not author (the `cardOffer` opt-in, the `generic` effect type, the `consume` outcome) and are therefore genuine checks. Two are read off the message (the outcome trigger from `isCritical` / `isMiss`, and the delivery from `activation` and `featureType`, through `deliveryOfCard`), which the attacking client authored and can update as the message author, so those catch a stale card rather than a hostile one. `entry.actorUuid` is likewise attacker-authored and is not cross-checked against the card's own actor, so a patched client could stamp an entry naming another character the same user owns and spend that character's pool into this card. Every refusal reports back to the requesting player over the reaction socket rather than notifying the GM who happened to execute it.

The outcome gate is a correctness fix, not only hardening. `offerStands` in `src/utils/reroll/rerollEntries.ts` is the one check for both paths. At roll time, `applyPostRollIncomingBehavior` runs it after any *automatic* reroll has already fired, so the offers stamped at card creation are covered. An *interactive* reroll resolved later on the card (a Reroll rule button) rewrites `isCritical` / `isMiss` afterwards, which can strand a `criticalHit` offer on a card that no longer crits. So the card runs `offerStands` again over its remaining offers and drops the ones the new outcome fails, and the executor re-checks the trigger as a backstop.

Two consequences of that clean-up are worth knowing:

- It drops *every* kind of outcome-gated offer, not only spends. A defender's unused `criticalHit`-gated `reroll` offer goes with them.
- It only ever drops. An offer that `applyPostRollIncomingBehavior` filtered out at card creation is discarded, not retained, so a reroll that turns a hit *into* a crit cannot bring a `criticalHit` offer back.

An already-spent entry is handled separately, because a reroll rebuilds the damage from `originalFormula`, which never contained a folded spend. `#carryFoldedSpendsAcrossReroll` re-applies the bonus when the new outcome still earns it, and otherwise refunds the dice and reverts the entry to unused so the stale-outcome filter takes it off the card. Only when the dice cannot be returned, because the pool or its item is gone, does the bonus ride on unearned, which still beats charging the player for damage the card does not show. All of this runs one write at a time per card (`runReaction` and `queueCardWrite` in `reactionRun.ts`), so two offers resolving together cannot overwrite each other's entry state.

## Damage reduction: flat, half (resistance), and immunity

`damageReduction` rules have a `mode`: `flat` (default) subtracts the resolved `value`; `half` halves the damage instead and ignores `value`. Monster actors additionally carry `attributes.damageResistances` and `attributes.damageImmunities` (damage-type keys, editable in the NPC meta config dialog); a matching resistance is equivalent to an untyped-scope `half` entry, and a matching immunity zeroes the hit outright.

A card is applied as a whole, through `resolveDamageForActor` (`src/utils/damage/resolveDamage.ts`), which splits the work by what each step is a property of.

Per damage packet, in `calculateDefenseAdjustedDamage`: outcome/armor halving → immunity (zero) → resistance halving (applies **once** per packet, no matter how many sources match — no quartering). These stay per packet because each is scoped to a damage type, and a target resistant to fire but not radiant must take the radiant in full.

Once per attack, over the packets together: flat rule reductions, then the banked one-shot reduction, then clamp at zero, then temp HP (inside `actor.applyDamage`). The rulebooks word every flat reduction as reducing an attack — Defend ("reduce damage from any single attack by your Armor"), Deflect, the Berserker's "That all you got?!" — and the minion-swarm rule calls out combining damage into "a single attack" as the thing that lets one Defend cover it. Both subtractions walk the packets in order, so an amount larger than the first packet carries into the next rather than being wasted on it. A *typed* flat reduction still only spends against packets of a type it is scoped to, so a fire ward never soaks the slashing half of a mixed attack, and a reduction is named in the Targets row only on the packets it actually spent against. The bank stays one-shot: spending any of it clears the effect and forfeits the rest.

Halving rounds up, matching the heavy-armor convention. The books do not settle halving-vs-subtraction ordering; halving first keeps flat reductions fully effective, and the one adjacent data point agrees with it (Fey Touched halves or doubles "before armor is applied", though that parenthetical is about armor rather than about rule reductions). `attributes.damageVulnerabilities` is stored and editable but **not yet automated** (the vulnerability rule interacts with armor and needs its own pass).

`message.cardDamage` (`src/documents/chatMessage/cardDamage.ts`) answers what a card's damage does to a target. Its `breakdown` (the Targets row), `preview` (the Defend window), `canApplyAll` and the plan that `applyAllDamage` (the button) applies all resolve the same packet set on the same creature, with the card's area maximize, so for a single target the previewed number is the number removed. One thing the preview does not model: the plan gives an actor targeted through two tokens its bank only once, while each token's preview row shows it. `applyDamage(value, options)` survives for callers that own a single node's damage — the minion group attack card, and the per-packet control on save-gated damage — and is a one-packet call into the same path.

`halveFirstAttack` is separate from resistance and from a Defend. It marks the actor in `afterPrepareData`. The first attack against that actor since its own turn started is halved with `Math.ceil`, after armor and resistance, and after a Defend halve. The stamp `{ combatId, messageId }` lives at `flags.<id>.firstAttackHalved`. The active GM writes it when an attack card that targets the actor is made, hit or miss, so a miss uses the halve up. Damage applied from a card that did not target the actor writes it at apply time, on a client that owns the actor. The card in the stamp still halves; a later card does not. `onTurnStart` clears the stamp when the owner's turn starts, as other 1/round limits reset. A save or other damage that is not an attack is not halved. Outside a started combat, nothing is halved. There is no button.

`halfDamageOnKill` is separate from ricochet. When an attack that carries the rule drops a creature to 0 HP, the client applying the damage may choose another creature within the rule's reach of the attacker and deal half the damage that was rolled, rounded down. Closing the prompt deals nothing. A creature who survives gives no splash. The amount is the outcome-scaled roll, before armor, resistance, and the first-attack halve, and the splash itself ignores those. It is not a second attack, so it does not crit, miss, or splash again. Reach is measured in spaces from the attacker's token: the card's speaker token, else the attacker's own token. With no attacker token on the scene of the kill, there is no splash. The attacker and the killed creature are not in the list. Large - Go for the Throat! uses a reach of 4.

The system never hides Active Effects: every enabled AE on an actor renders on the token, on the canvas conditions panel, and in the sheet's effects lists, regardless of what created it. New rules that back their state with an AE get this visibility for free.

## Modifying incoming attacks (`modifyIncomingAttack`)

`modifyIncomingAttack` rules modify attacks made against an actor. The `modifier` field picks the effect:

| Modifier | Applies | Effect |
| --- | --- | --- |
| `disadvantage` | Automatic, pre-roll | One disadvantage level per matching rule, pushed into the attack roll's `rollModeSources` (cancels 1-for-1 with advantage) |
| `autoMiss` | Automatic, pre-roll | The attack roll is forced to a miss (`forceMiss` on `DamageRoll`), even against attacker-side "cannot miss" effects |
| `raiseMissThreshold` | Automatic, pre-roll | Raises the highest primary-die result that misses to the rule's `missThreshold` (`missThreshold` on `DamageRoll`). The bandit Parry trait sets 2, so attacks miss on a 1 and a 2 |
| `redirectToSelf` | Interactive | An Interpose offer: when an ally within `range` spaces is targeted, the rule's owner may swap in as the target |

`disadvantage`, `autoMiss`, and `raiseMissThreshold` fire when the rule's owner is the attack's target; the predicate is tested against the owner's own domain at attack time (positional tags such as `alliesAdjacent` are fresh). `redirectToSelf` is protector-side: it fires when an ally within `range` spaces (default 2) is targeted, with the predicate tested against the protector's own domain.

Miss thresholds are absolute values, not increments, and several matching rules resolve to their maximum rather than their sum. Parry is a fixed "misses on a 1 and a 2", and two Parry sources do not make it 3. The threshold sits behind `canMiss`, so an attacker who cannot miss ignores it entirely, and a max-face primary die crits rather than missing.

These rules are not consulted during data preparation. The attacker's activation flow (`ItemActivationManager`, and the Zephyr unarmed strike path) reads the first target's rules through `computeIncomingAttackPlan` (`src/utils/incomingReactions/incomingAttackModifiers.ts`) when the attack roll is built. Scope limits: only the first target is consulted (matching the `targetCondition` precedent), AoE attacks are exempt because their single shared roll must not absorb one target's defensive rules, and the opportunity-attack panel, heroic-action macro, deferred-damage chat flow, and minion group attack cards are not covered.

### Interactive reactions

Interactive offers are stamped onto the attack card at creation (`incomingReactions` in `src/models/chat/common.ts`) and rendered as buttons visible to the acting actor's owner and the GM. Clicks route through a GM proxy socket (`src/utils/incomingReactions/incomingAttackReactions.ts`, same pattern as `combatTurnActions.ts`); the primary active GM's client mutates the message. That routing is not optional for any kind: a chat message is updatable only by its author or a GM, and a single writer is what stops two concurrent reactions from clobbering the `incomingReactions` array.

`redirectToSelf` is a defender-side reaction to the attack, sourced from the protector's `modifyIncomingAttack` rules. `reroll` comes from a `reroll` or `changeDie` rule of the attacker, the first target, or an ally of the attacker (see [Ally rerolls, one die, and a choice of result](#ally-rerolls-one-die-and-a-choice-of-result)). `spendPoolForDamage` is attacker-side: it comes from the attacker's own `diceConsumer` rules (see [Card-side pool spends](#card-side-pool-spends)). A forced miss makes the defender's offers moot, so none are stamped alongside it; attacker-side offers are filtered against the resolved outcome, so an outcome-gated one drops out on a miss regardless.

Interpose offers come from two sources. Every living allied character within 2 spaces of the target gets the baseline heroic Interpose offer without needing any rule; using it spends the standard combined reaction through the combat tracker (with the usual already-spent confirmation). A `redirectToSelf` rule adds feature-granted offers that can bend the baseline range or let a non-character protect (such as a Beastmaster companion). A rule offer still costs the Interpose: the action, the 1/round limit and the already-spent confirmation (`spendInterpose` in `src/view/chat/components/spendInterpose.ts`), because the rule changes only the range. When the same token qualifies both ways, the rule-granted offer wins.

Using an Interpose offer swaps the attack card's target for the protector and posts the standard Interpose reaction announcement. Damage, armor, and reductions then resolve against the new target when the GM applies damage. Token movement (the protector entering the ally's space) stays manual. A reroll rebuilds the damage roll from its serialized options on the GM client (dice animation happens there) and records the discarded roll on the damage node; rerolling after damage was already applied is not blocked, so apply damage last. Only the primary damage node (the first `DamageRoll` in the effect tree) is rerolled, and the card's hit/crit outcome mirrors that node. Attacks that fan out into multiple independent damage rolls are outside this scope.

### Ally rerolls, one die, and a choice of result

**Ally scan.** `scanRerollAllies` (`src/utils/reroll/rerollAllies.ts`) runs once, when the roll is made: in the attack plan, the deferred damage roll and the three check card paths (`collectCheckRerolls`). It walks the roller's scene tokens (not hidden, not the roller) for actors with a `usedBy: 'ally'` rule, and records whether each is an ally (two player characters always; otherwise `areAllies`) and its spaces from the roller (`spacesBetween`). `collectRerollEntries` stamps an entry for every match, with `side: 'ally'` and the ally's `tokenUuid`. An entry that failed the disposition or the Reach (`reach`) keeps `leftOut` with the reason; `usableRerollEntry` refuses it, so it has no button, and the GM line lists it. `addLeftOutReroll` (GM only) clears `leftOut`. At card time the context's allies come from the card's own entries (`alliesOnCard`), never from a new scan, so a token that moves later changes nothing.

**One die.** A rule with `die: 'primaryDie'` or `'pickedDie'` goes through `rerollableFor` (`src/utils/reroll/rerollDieChoice.ts`), which swaps the target's `makeRoll` for `rerollOneDie` (`src/dice/oneDieReroll.ts`). That copies the evaluated roll, gives the die a new result, keeps the highest or lowest again, drops the dice the old result made explode, rolls new explosion dice at a new max (in the term's own style, standard or vicious), and calls `DamageRoll#refreshOutcome` for the total, crit and miss. The roll changes of the rule are ignored for one die. The GM checks a picked die against `pickableDice` before it rolls. A damage roll is rebuilt without its folded spends (`removeFlavoredBonusesFromRoll`), because the place step folds them in again. Dice So Nice throws only `diceToThrow`, the dice the reroll drew.

**A choice of result.** A rule with `keep: 'rollerChooses'` or `'ownerChooses'` pays, rolls and throws, then writes `system.pendingKeep` (the new roll, its history record, both totals and outcomes, the chooser's actor) and stamps the entry used; `rolls` keep the old roll. A Keep click is the `rerollKeep` socket request; `resolveKeepChoice` runs on the primary GM, checks the user is a GM or owns the chooser, and either runs the normal place step with the kept roll (`thrown: true`, so no second throw) or writes only the history. Every place step writes `pendingKeep: null`. While it is set, `canStillUseReroll`, `cardDamage.canApply`, `cardDamage.canApplyAll` and both apply methods refuse.

### The shared roll-use part: `RollUseRule`

`reroll`, `changeDie`, `makeCrit` and `changeResult` extend the abstract `RollUseRule` (`src/models/rules/_rollUseRule.ts`), the part of every rule a creature uses on a roll after it is made. `RollUseRule.rollUseSchemaParts(namespace)` gives the shared fields in four parts, so a rule can put its own fields between them:

- `roll`: `rolls`, `saves`, `skills`, `abilities`, `usedBy`, `reach`.
- `when`: `otherCreature`, `outcome`, `attackDelivery` (attacks only, through `showWhen`). `outcome` shows for all rolls but `makeCrit`. `failed` is a miss on an attack.
- `related`: `relatedStat`, on `reroll` and `changeResult` only. `coversRoll` reads it against the save key, `CONFIG.NIMBLE.defaultSkillAbilities`, the ability key, or `roll.stats` of an attack.
- `cost`: `chargePoolIdentifier`, `chargeCost`, `manaCost`, `woundCost`, `heroicReaction`, `actionCost`, `oncePerRoll`.
- `note`: `cardHint`, `cardHintWhen`.

The words stay under `NIMBLE.rules.reroll.*`, except the few that say what the rule does (`rolls.label`, `chargePoolIdentifier.hint`, `chargeCost.hint` and the `oncePerRoll` field), which go under `NIMBLE.rules.<namespace>.*`. `rollFormGroup()`, `useFormGroups(between)` and `noteFormGroup()` give the form groups, and `rollUseTooltipTypes()` the tooltip types.

`offersUseOn({ side, roll, other, card })` is the one gate: `coversRoll` (an embedded item, the predicate, the roll kind, the side, `ruleOtherCreatureMatches`, then the attack delivery or the check keys, as a check has no target side, then `relatedStat`), then `waitsForFailure` against `card.result`, then `canPayUseCost`. The stamp step has no card, so a rule for a failed roll is stamped on every check, and the live gate hides it on a known success. Client and GM use the same live gate. `cardHintFor()` gives the note when `cardHintWhen` passes. Like the Reroll rule, the class is read when a card is posted and again when the rule is used, never during data preparation.

`rerollEntries.ts` treats both types as one (`isRollUseRule`): a `changeDie` rule stamps a `kind: 'reroll'` entry with `use: 'change'`, and a rule with a note stamps `hint`. The side, outcome, delivery, Reach and cost checks are the same. A target-side entry is for the first target, as for a reroll.

**Action cost.** `actionCost` (0 or 1) is part of `UseCost` (`types/useCost.d.ts`). Only a character combatant in the started combat pays it (`actionPayer`). On its own turn, `canSpendActions` needs the actions, and the pay step lowers the current actions. Off its turn, it lowers the pending actions, so the next turn starts with fewer. Both go through `requestCombatantActionDelta`, and the refund adds the same delta back. It is not a heroic reaction and has no per-round limit. Like charges, mana and Wounds, it is not checked or spent with resource spending automation off.

### Change a Die: one die to a fixed face

A `changeDie` entry goes through `CardRerolls#changeToPick` on the client (the dice from `diceForRule`, which drops the dice's `bonus` for a set that does not add it, and `setsValue` for a set rule) and then the same `incomingAttackReaction` socket request as a reroll (`requestIncomingAttackReaction`), with the picked die and, for a set rule, the `value` (`faceFrom` accepts a whole number above 0 only). On the primary GM, `#applyChange` builds the target with `changeableFor` (`src/utils/reroll/rerollDieChoice.ts`) and runs `rerollWithRule` with a `change`, so the step is the same as for a reroll: pay, change, record, place, and give the cost back on a throw. Modify Reroll rules do not apply to a change. The rule's `dieChange` is a `DieChange` (`types/dieChange.d.ts`): `{ mode, value }`, plus `addsBonus: true` for a set when the rule's `addsBonusOnSet` is on. `#applyChange` puts the picked value into it and keeps `addsBonus`. The record has `use: 'change'` and `change: { mode, value }` (`value` 0 for a set); `previous` and `next` are the faces of the die.

`changeOneDie(roll, ref, change)` (`src/dice/oneDieReroll.ts`) copies the evaluated roll and changes one die of the copy:

- **Clamp.** The new face is the set value, or the shown face plus the amount, kept between 1 and the die's faces.
- **No keep rule run again.** `changeDieInTerm` (`src/dice/rerollDieInTerm.ts`) writes the face in place. A kept die stays kept and a dropped die stays dropped. A face that does not change does nothing.
- **Explosion cut or added.** The dice the old face exploded into are cut (`cutExplosion`). A kept die at its new max explodes in the term's style, standard or vicious, through `explodeAtMax`, which `rerollDieInTerm` also uses. A dropped die at its max does not explode. The explosion dice are drawn with `rollOneDieFace`, so manual dice entry and dice modules work, and `thrown` holds only those dice (null when none).
- **Primary Die bonus.** Only the kept base die of the Primary Die can hold the bonus; an explosion die never does. A set with no `addsBonus` is the final face: no bonus. A set with `addsBonus` gets the bonus, up to the max. An add moves the face as it is. `DamageRoll#primaryDieChanged(term, base, bonusOnFace)` takes out the damage past the max (`_removePrimaryDieExcess`), drops `primaryDieValue` when the face is different, and sets `primaryDieBaseResult` to the face before the bonus. With `bonusOnFace` false it sets the roll option `primaryDieBonusOff`, and `primaryDieBaseResult` is the face itself. While it is set, an add keeps it, the Primary Die line (`primaryDieLine` in `damageRollDetails.ts`) says the bonus is not added, and `primaryDieBonusOf` gives a `base` equal to the face, so a reroll of the die gets the bonus again. `primaryDieRerolled` and a set with `addsBonus` clear it, and a reroll of the whole roll drops it (`rerollOptions`).
- **Outcome.** `refreshOutcome` works out the total, crit and miss again. The place step then does what a reroll does: stale offers dropped, new entries added, charge recovery, crit triggers and Movement Offers.

A negative Primary Die bonus now stops at 1, in `DamageRoll` and in `rerollDieInTerm`, so a change by add and a reroll agree.

### Change a Result: a change of the total, with no change of the roll

`changeResult` (`src/models/rules/changeResult.ts`) stamps a `kind: 'reroll'` entry with `use: 'result'`, on save, skill check, ability check and Initiative cards only. `initiative` is in `RollUseKind`, not in `REROLL_ROLL_KINDS`, so no other rule's form offers it. A click or a Remove on an Initiative card writes to the card's own combatant with `followInitiativeCard()`. `change` is `succeed`, `setTotal` or `add`. `resultUseFor(roller)` reads `formula` with `getDeterministicBonus` against the roll data of the one who rolled, and returns `{ change, value, stat }`, or null when the formula gives no number. `stat` is the ability key when the formula is `@<ability>` and nothing else, so the card can say "+3 STR" with no field for those words. A character's roll data has the keys `@strength`, `@dexterity`, `@intelligence`, `@will`, and the skill keys.

**Gate.** The stamp step passes no card, so an entry is stamped whenever the rule covers the roll. The live gate (`usableRerollEntry`) passes `RerollRollContext#card` (`total`, `changes`, `roller`) to `offersUseOn`, for this use only. There the rule hides a `succeed` of its own that stands, a formula with no number, a `setTotal` with `onlyIfLower` when the total is not below the value, and any other `setTotal` when the total is already the value. The entry stays on the card, so its row comes back by itself after a Remove or a reroll.

**The card.** `system.resultChanges` (`src/models/chat/common.ts`, on the three check card models) holds one `ResultChange` per click, in order. A card posted before it reads as empty. `rolls[0]` does not change: the roll stays what the dice gave. `resultTotal(rollTotal, changes)` (`src/utils/rolls/resultChanges.ts`) folds the clicks that stand onto the roll's total. These read it: `CheckCardRolls` (the total), `checkResultOfCard` (the small line, `opensByItself` and `saveResolved`), `RerollRollContext#card` and the old result of a Keep (`RerollableRoll#shownTotal`). In `checkResultOfCard`, a standing `succeed` gives `succeeded`, and a standing `setTotal` leaves no natural 1 or 20 to read. Repeats of one add share one `lineId`, so one history line grows, and the clicks stay flat so that a change between them keeps its place in the total.

**A click.** `CardRerolls#applyResultChange` runs on the primary GM after the usual gates: `payCost`, then one write of the entries and the new click. `rerollWithRule` is not used, because no roll is made. A throw in the write gives the cost back. A rule that can still pay gets a new waiting entry.

**Remove.** `requestResultRemoval` goes to the primary GM on the `resultRemoval` socket type. `CardRerolls#resolveResultRemoval` allows a GM or an owner of the actor whose feature made the change, and refuses while a Keep waits. It writes the card first, so a second request finds no line and gives nothing back two times. Then it gives back `paid` (charges, Mana, Wounds) with `giveBack`, and stamps new entries for a rule that can pay now. A click records no action and no heroic reaction: their give-back writes a stored action count or a turn-bound delta, which can be stale long after the click. So they stay spent.

**A new roll.** The check card's `write` sets `retired: true` and `before` on each standing click (`retireResultChanges`), in the same write as the new roll. It reads `changes.rerolls.at(-1)?.use`: a Change a Die record keeps the clicks, because the roll is the same roll with one new face. A retired click has no Remove, and the `resultSumText` box leaves it out.

`saveResolved` needs no code for this: a write to `resultChanges` is an `updateChatMessage`, and `checkResultOfCard` reads the new result.

**No damage.** `change: 'noDamage'` is for the target side of an attack, with `attackTrigger` `hit`. A `RerollRollContext#card` on an attack has `changes` and `damageApplied`. Target rules on a card with 2 or more targets stamp only for this change (`fitsTargetCount`, at the stamp only). `noDamageEntries` stamps them in `NimbleChatMessage#_preCreate`, `#addTargets` and a redirect, so an area card has them too. The `ResultChange` has `targetTokenUuid`. `noDamageTargetsOf` gives the covered tokens to the plan step of `applyAllDamage` and `applyDamage`, before any reduction, so a banked reduction stays, and to `cardDamage.breakdown`. The apply step writes `system.damageApplied` on a card with a result entry or line, and from then on the row and Remove stop. A reroll does not retire the change.

**Counts as a natural 20.** `change: 'countsAsNat20'` has two forms. With `isRuleAutomationEnabled()`, `naturalResultChange` writes an automatic change at posting (`collectCheckRerolls`) and in the check card's `write`, for the first rule whose `countsAsNat20On(roll)` passes and a total of 1 or less. `automatic: true` has no cost and no Remove. A new roll retires the old one, and a change of a die replaces it. With the toggle off, the rule offers a row with the same `resultUseFor` value. The value is `20 + rollModifier` when clicked, and `20 + total - kept die` when automatic.

**Another stat.** `useAnotherStat` on a `reroll` needs `die: 'wholeRoll'` and stamps `anotherStat` on the entry. `rerollStatsToPick(entry)` gives the choices from `RerollableRoll#statChoices`, and the click carries `stat` through the same socket request. `withStat` builds the new roll. An attack swaps the name in `originalFormula` (`swapStatInFormula`) and reads values from the roll's stored data. A check moves the labelled modifier (`moveLabelledModifier`) by the difference of `${stat}Save` on a save or `@stat` on a check, and sets `options.statUsed`, so a second swap starts from that stat. The card key does not change.

### Primary Die Bonus

`primaryDieBonus` (`src/models/rules/primaryDieBonus.ts`, group `bonuses`) is read when the attack roll is built, never during data preparation. `collectPrimaryDieBonuses(attacker, delivery, target)` (`src/managers/ItemActivationManager.ts`) asks each rule's `bonusFor({ delivery, other })`: an embedded item, the predicate, `matchesAttackDelivery` (an attack with no delivery matches only `any`), `ruleOtherCreatureMatches` against the sole target, then the resolved `value`. `ItemActivationManager` adds the sum to the dialog's `primaryDieModifier`, so the rest is the normal "Add to Primary Die Result" path, and a reroll keeps it. An AoE attack, and a roll with no Primary Die, get none. The lines (`label`, `value`, `itemUuid`) are stored on the card in `system.primaryDieBonuses` (the shared `common.ts` field of the feature, object and spell cards) and drawn by `RerollHistory` at the roll.

### Crit face, Forced Crit and Multi-target Attack

`critFaceOf(faces, options)` (`src/dice/critFace.ts`) is the one place that reads the lowest kept face that crits: `criticalThreshold`, `critRange` and `forcedCrit`. A crit below the max rolls the Primary Die one more time in `DamageRoll#_rollCritDice`; those dice explode only on the max. `forcedCrit: 'always'` makes the crit face 1 and stays through a reroll or a change (`critStays`); `onHit` starts at the lowest face that is not a miss and is worked out again. `DamageRoll#makeCritical` is a Make It a Crit click: `forcedCrit: 'always'` on a copy of the roll, the face stays. A `forceMiss` beats every Forced Crit.

An attack with 2 or more targets and no area sets `multiTarget`: the Primary Die stays, with `canCrit` and `canMiss` false.

### Attack Outcome and the Incapacitated group

`attackOutcome` (`src/models/rules/attackOutcome.ts`) is read when the roll is built, by `collectAttackOutcome` (`src/utils/damage/collectAttackOutcome.ts`), for item attacks and Unarmed Strike. It returns the roll options and `outcomeSources`: the names per change, which `attackOutcomeTags` (`src/view/chat/components/attackOutcomeTags.ts`) turns into tags at the roll. `collectAttackOutcome` also gives the built-in Incapacitated group crit (`src/utils/damage/incapacitatedTarget.ts`). With Feature Effects off, both are `use: 'crit'` entries: `attackOutcome` through `offersUseOn`, the built-in one through `incapacitatedTargetRule` in `rerollEntries.ts`, a rule-like object that no item holds and `findRerollRule` finds by its id.

`attack:damageType:<type>` tags reach only Attack Outcome predicates (`attackTags`, `NimbleBaseRule#domainWith`), from the primary damage node.

### Damage Back

`damageBack` (`src/models/rules/damageBack.ts`) is read by `CardDamageBack` (`src/documents/chatMessage/cardDamageBack.ts`). `damaged` is read after a card's damage is applied; the amount is each target's `adjustedDamage`. `attacked` is read when the attack card is made, hit or miss. `tempHpReduced` is read when the attack takes temp HP the holding effect gave. `missed` is read only when an attack misses the owner: `registerAttackMissHooks` (`src/hooks/attackMiss.ts`) calls `afterMiss` on the active GM and emits `attackMissed` (`systemHookName`). `ruleEventDispatch` sends that hook to the target's `onAttackReceived` only. The attacker's `onItemUsed` waits for Apply Damage, as on a hit, and a `damageApplied` for the creature the miss was reported for skips `onAttackReceived` (`missReportedFor`). A hit does not emit it. The miss uses the same scope as `modifyIncomingAttack`: the first target only, and not an area, an opportunity attack, a minion group attack card, or deferred damage. The card flag `attackMissed` holds the uuid of that creature, so the miss is reported once. Reports and take-backs of one card run in a queue. An update of the card counts only when it changes `system.isMiss`. A `missed` record is never dealt on its own, and it ends its effect only when it is dealt. A reroll into a hit calls `dropMissed`, which removes the `missed` records not dealt yet, and clears the flag. Records are in `system.damageBack`, drawn by `DamageBackLines.svelte`. A click goes to the primary GM on the `damageBack` socket type. No `damageApplied` fires for damage given back, so it cannot start again.

### Legacy `forceReroll`

The `forceReroll` modifier is gone; the `reroll` rule does its work. Chat messages are not migrated, so old attack cards can still hold `incomingReactions` entries with `kind: 'forceReroll'` and the `rerollTrigger` / `rerollWithDisadvantage` fields. The card schema still accepts them so those cards validate. Nothing makes such an entry any more: the card does not show it, and the GM socket ignores a request for it.

### Pending Wounds

`giveWounds` asks `alterPendingWound` (`src/utils/wounds/pendingWound.ts`) before it writes. A `pendingWound` rule (`src/models/rules/pendingWound.ts`, group `triggers`) can stop the Wounds, lower the number, set the number, or give them to the source or to the creature with the rule. The amount is a number. The rule sees the source, the cause (`direct`, `dropToZero`, `dyingDamage`, or `redirect`), whether it is a crit, and the headroom left before the last Wound.

A stopped Wound does not land, and `onWound` still runs once for each Wound stopped. Lower and set do not run it for the Wounds they take off. A redirect is pending again for the creature who receives it. A redirect back to someone already in that chain stays where it is.

`woundImmunity` (`src/models/rules/woundImmunity.ts`, group `conditions`) stops every pending Wound on the creature that has it, and those Wounds still run `onWound`. It has no duration of its own: put it on an effect that ends when the turn ends.

`wouldDropToZero` (`src/models/rules/wouldDropToZero.ts`) is a separate event. `resolveWouldDropToZero` reads it when HP would fall from above 0 to 0, from `applyDamage` or `setCurrentHP`. Preventing the drop writes no HP and grants no Wound from that drop. Floor leaves the creature at 1 HP and does not grant that Wound. `useItem` always asks, and only when the rule's item can be used now: `askOwner` opens the roll window of the item, with the damage as a lead line and "Let it happen" on Cancel. A use prevents the drop, then the item's steps run. The use goes through `prepareUseOf` of the creature, so it spends its action in a started combat, and the actions check comes after the window. A close, or no answer in 5 minutes, lands the drop on the HP at the time of the answer. `woundInstead` is a separate gain. Damage while the creature is already at 0 HP is not this event. On a hero, `applyDamage` gives that damage 2 Wounds, or 3 when the damage card is a crit that hit, with cause `dyingDamage`. Damage that temp HP take counts. Turn damage counts the Wounds that `applyDamage` gives, so its Undo gives them back.

A would-drop rule with a charge pool matches only while that pool has a charge, and spends one when the change sticks. Declining the move afterwards does not give the charge back, and a missing token does not undo the drop. `onlyAttack` matches an attack card only. Setting HP to 0, and damage that is not an attack, do not match it. A move direction of away offers a move away from the attacker. With no attacker token the offer is in any direction. The token is not moved for the player. Ha! I'm Over Here! uses this: once per safe rest, an attack that would drop the hunter to 0 HP is prevented, and they are offered a move of up to their speed away from the attacker.

Automatic rules run first, in priority order. The first automatic drop wins. A rule set to Ask asks the player who owns the creature with that rule, on their own client (`askOwner`). When no such player is online, the client that runs the event asks. A no, a closed dialog, or no answer leaves the Wound or the drop as it was. A move distance reads `@speed` as the walk speed of the creature who moves. A Wound from a card names the actor that speaks the card as its source; a condition rule names its own actor, and turn damage the actor of its rule.

A pending-Wound rule with a charge pool matches only while that pool has a charge, and spends one charge when the change sticks. Declining the ask does not spend.

`watch: allies` plus a move distance offers the move to the creature who would take the Wound or the drop. A missing token does not undo the decision.

A `freeMove` with trigger `onWound` offers a move after a Wound is written, once for each Wound of that update, on the active GM (the `woundsGained` rule event). The player who owns the creature is asked first, on their own client. Declining spends nothing and leaves the token where it is. Large Protect Me! uses that before level 7, limited by its encounter charge pool. From level 7 the same pool gates a pending-Wound rule on the hunter (`watch: self`) that stops the Wound and then offers a move of 12. Level 15 raises the pool to 2 per encounter. The move is an offer. The token is not moved for the player.

A voluntary Wound cost and a click on the Wound meter do not go through the pending event.

`safeRestWounds` (`src/models/rules/safeRestWounds.ts`, group `resource`) changes the 1 Wound a safe rest heals. With no such rule, a safe rest still heals 1, and never more than the creature has.
