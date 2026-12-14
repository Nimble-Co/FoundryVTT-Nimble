---
title: "Spells"
---

# Spells

On this page you will build **Emberlance**, a complete custom damage spell: a Tier 2 Fire spell with range that hurls a lance of flame for 2d8 fire damage, and grows by +1d8 for every extra mana spent on it. By the end you will know every field on the spell sheet, how upcasting is configured, and how to get the spell into a player's hands.

::: tip Learn from the compendium
The **Spells** compendium is full of finished examples. *Glacier Strike* shows simple upcast scaling (+1 area size per extra mana) and *Heal* shows choice-based scaling (+1 target, +4 reach, *or* +1d6 healing). Open them alongside this page.
:::

## Step 1: Create the spell

In the **Items** sidebar, click **Create Item**, name it *Emberlance*, and choose the **Spell** type. The spell sheet has six tabs:

- **Summary**: a read-only view of the spell's descriptions, formatted the way players will read it.
- **Description**: three text editors (**Base Spell Effect**, **Upcast Effect**, and **Higher Level Effect**). The Summary tab only shows the upcast section for tiered, non-utility spells.
- **Configuration**: tier, school, properties, and scaling.
- **Activation**: cost, targets, and the damage itself. This works exactly like item activations; see [Item Activations & Effects](activations.md).
- **Effects**: the effects that the spell gives. See [Item effects](effects.md#item-effects).
- **Macro**: an advanced scripting slot; see [Macros](../gm/macros.md).

Spell sheets have no Rules tab. Passive bonuses belong on features and objects, not on spells.

![A new spell item open on the Configuration tab](/images/documentation/fresh-created-item-example.png)

## Step 2: Tier, school, and properties

On the **Configuration** tab:

- **Spell Properties**: toggle any of **Concentration**, **Range**, **Reach**, **Secret Spell**, and **Utility**. Selecting Range or Reach reveals the matching distance configuration. Marking a spell as **Utility** hides the tier and scaling sections entirely, because utility spells sit outside the tier system. Selecting **Concentration** is all it takes to make casting the spell apply the [Concentration condition](../playing/concentration.md) to the caster. Don't add a condition effect for it as well.
- **Spell Tier**: **Cantrip** or **Tier 1** through **Tier 9**.
- **Spell School**: **Fire**, **Ice**, **Lightning**, **Necrotic**, **Radiant**, or **Wind**, each with its icon.

For Emberlance: enable **Range** (set it to taste), pick **Tier 2**, and the **Fire** school.

::: info Mana cost is the tier
There is no separate "mana cost" field. Casting a tiered spell automatically deducts mana equal to its tier from the caster, so Emberlance costs 2 mana. Cantrips are free. Upcasting (below) spends more. The deduction happens on its own when the spell is cast from a character.

A class can redirect that cost. If its Spellcasting config names a charge pool, its casters spend that pool instead of mana, and the spell's own fields do not change. See [Cast with a charge pool](classes.md#cast-with-a-charge-pool).
:::

::: tip The raw data editor
The Configuration tab has a small code button in its top corner that swaps the form for a raw data editor. You will rarely need it, but it exposes everything at once, including the spell's optional class restriction list, which limits a spell to specific classes instead of "every class that grants its school".
:::

## Step 3: The damage (Activation tab)

The spell's effect is a standard activation. For Emberlance:

1. On **Activation → Core**, set the cost to 1 **Action**.
2. On **Activation → On use**, add a **Damage** entry: formula `2d8`, damage type **Fire**, with **Can Miss** and **Can Crit** on, and a **Damage Outcome** of Full Damage under **On Hit**.

Anything an item activation can do, a spell can do: saving throws with half-damage outcomes, conditions, templates for area spells, notes. All of it is covered on [Item Activations & Effects](activations.md). Configure it there, and it just works when the spell is cast.

## Step 4: Upcasting (the Spell Scaling section)

For tiered, non-utility spells, the Configuration tab ends with **Spell Scaling**. Pick a mode:

- **None**: the spell cannot be upcast.
- **Upcast**: a fixed set of improvements applies for each extra mana spent.
- **Upcast Choice**: the caster picks one enhancement from a list you define.

With **Upcast** selected, click **Add Delta** to add entries under **Per Upcast Step**. Each delta has an **Operation**:

| Operation | Extra fields |
| :--- | :--- |
| **Flat Damage** | a number added per step |
| **Dice** | a die count and size (d4-d20) added per step |
| **Reach** / **Range** | distance added per step |
| **Targets** | extra targets per step |
| **Area Size** | template growth per step |
| **DC** | save DC increase per step |
| **Armor** | armor granted per step |
| **Duration** | duration added per step. On a Concentration spell, Concentrating lasts the new Duration |
| **Condition** | a condition id applied per step |
| **Raise Effect Rule** | an Apply Effect node, a **Rule** of its effect, a **Number** of that rule, and the amount added per step (a **Formula** for a formula field) |
| **Lengthen Lasts Until** | an Apply Effect node, a **Moment** of its effect's Lasts Until that has a number, and the amount added per step |

Damage, dice, and DC deltas also offer a **Target Effect** picker that sets which effect in the activation tree the delta modifies. Leave it on **Auto (first match)** unless the spell has several damage entries.

For Emberlance, add one delta: Operation **Dice**, count 1, die **d8**.

::: details Raise Effect Rule and Lengthen Lasts Until
**Raise Effect Rule** changes the effect that an Apply Effect node puts on its recipients, not the item's own effect. Pick the node, then a rule of its effect (listed by its label, or its rule type when it has none), then the number field to raise. When someone applies the effect from the card, the system adds the upcast amount to that field on the copy. In *Condemn*, each upcast step adds 1 to the advantage of its Held Roll Change rule.

A rule field that holds a formula, such as the **Value** of a Damage Bonus, takes a **Formula** instead of a number. The system adds the formula once for each upcast step, before it reads the `@` references, so `@key` reads the caster. An upcast of *Enchant Weapon* with **Formula** `@key` adds +KEY damage for each step. A die formula such as `1d4` adds a separate die for each step.

**Lengthen Lasts Until** makes the effect of an Apply Effect node last longer. The **Moment** list shows the moments of that effect's Lasts Until that have a number: a count of turns ("the end of their 2nd next turn") or a time ("for 1 minute"). Each upcast step adds the **Value** to that number on the copy. The card row shows the longer Lasts Until before anyone clicks. In *Cryosleep*, each step adds 1 turn asleep.
:::

With **Upcast Choice** selected, you instead click **Add Choice**, give each choice a label players will read (the compendium *Heal* uses "+1 target", "+4 reach", "+1d6 healing"), and fill in each choice's own deltas.

![The Spell Scaling section with Upcast mode selected and a single +1d8 dice delta configured](/images/documentation/spell-scaling-upcast.png)

## What the caster sees

Casting a spell opens the cast window. It contains the roll mode selector, the **Add to Roll** field, and roll options that every activation window has (see [Item Activations & Effects](activations.md)), plus the upcast controls when the spell can be upcast:

- **Cast at tier** buttons, one for each tier from the spell's base cost up to the caster's highest unlocked spell tier. While the **Costs** automation setting is on (see [Settings](../gm/settings.md)), the buttons also stop at the caster's current mana. The caster clicks the tier to cast at, and that tier is the total mana they spend;
- for a class that casts at its highest tier, no tier buttons at all. The window states the tier the spell will be cast at and what it costs. A spell that does not scale is unaffected: it casts at, and costs, its own tier;
- for a class that pays with a charge pool, no tier buttons either, and none whether or not it also casts at its highest tier. The pool cost is the same at every tier, so it buys no upcast steps. Such a class spends its charge pool rather than mana, and the window names the pool and the amount;
- for Upcast Choice spells, a **Choose Enhancement** list of your labeled options;
- an **Applied Effect** preview listing exactly what the chosen upcast adds ("+2d8 fire damage").

A spell that cannot be upcast (or, with Costs on, a caster without spare mana) just gets the normal roll controls. A character cannot cast a spell whose tier is above their highest unlocked spell tier: the cast is refused with a notice, whether it comes from the sheet, a macro, or a spell that does not scale. An actor with no spell tier ladder at all, such as a monster, always casts at the spell's own tier. Holding **Alt** skips the window: an ordinary caster then casts at the spell's base tier, and a class that casts at its highest tier still casts at that tier. The exception is an Upcast Choice spell under such a class, where the window opens anyway so the caster picks the enhancement. A macro that skips the window cannot cast that spell at all unless it names the enhancement, because nothing may pick one for the caster. When the caster confirms, the upcast changes are baked into the rolls and the cost is deducted: the total mana for most classes, or the declared charge pool for a class that pays from one.

![The cast window for an upcastable spell, showing the Cast at tier buttons and the Applied Effect preview](/images/documentation/roll-dialog-spell-upcast.png)

## Getting spells onto characters

Three routes, from manual to automatic:

1. **Drag and drop.** Drag the spell from the sidebar or a compendium onto a character sheet. Fine for one-off grants and testing.
2. **The character creator and level-up.** School selections made during character creation and leveling pull in matching spells automatically, including your homebrew, provided its school and tier are set correctly.
3. **A grant-spells rule.** Add a **Spells** grant rule to a class feature (or any rule-bearing item). It can grant by school-and-tier filter, grant specific spells you drop in, or present a school/spell choice to the player. See the [grants reference](../reference/rules-grants.md).

On any item other than a class feature or a background, such as a class, an object or a boon, the rule gives the hero a **Granted Spell** at once: a spell row on the Spells tab whose line names the item, such as "From Shield of Light". A weapon, armor or shield gives its spells while it is equipped. Any other object gives them while the hero has it. When the item leaves the hero or is unequipped, its Granted Spells leave too.

::: details How a Granted Spell behaves
- Only the specific spells and the school-and-tier filter work on these items. **Known** adds no school here. Only the creator and level-up windows ask for a school or spell choice, from a class feature or a background. On a class or a subclass, a choice rule with a level condition only unlocks spell tiers.
- Each item gives its own row. Two wands of Fly give two Fly rows, and a spell the hero already knows stays as a separate row that the grant never changes.
- A player can delete a Granted Spell. It comes back only when its item is equipped again, or given back to the hero.
- A change to the rule's spells changes the Granted Spells at once: the spells it no longer names leave, and new ones come. A spell that the player deleted stays deleted while the rule still names it.
- While a transformation makes the item Unusable, its Granted Spells leave. They come back when the transformation ends.
- A Granted Spell dragged to another character is a normal spell there.
:::

Three settings on the rule change how its Granted Spells are cast, with no edit to the spell. Each one starts at the normal spell limit:

- **Always cast at tier**: every cast resolves at this tier. It has priority over a class that casts at its highest tier.
- **Mana**: with **None**, the grant pays the mana of the cast, or the class's own spell cost. An upcast above that tier still costs mana. Other costs from rules, such as charges, still apply.
- **Unlocked tier**: with **Ignore**, the hero can cast the spell above their unlocked tier. An upcast still stops at the unlocked tier.

::: details How the settings apply
- Example: a wand of Ignite (tier 1) with Mana **None** and Unlocked tier **Ignore** lets a Berserker with no mana cast Ignite at tier 1. A Mage who has unlocked tier 3 casts it for free at tier 1, or upcasts it and pays only the mana above tier 1.
- The cast reads the settings, so an edit of the rule changes the next cast of a Granted Spell that the hero has already.
- A spell that the hero knows on their own keeps the normal limits, also when the grant gives the same spell.
- A fixed tier above the hero's unlocked tier needs Unlocked tier **Ignore**, or the cast is refused.
- A fixed tier below the spell's own tier casts at the spell's tier. A spell that does not scale casts at its own tier, as with a class that casts at its highest tier.
- With Mana **None**, a rule that adds mana to a cast adds nothing. A rule that takes mana off makes an upcast cheaper.
:::

::: warning Check the school and tier
Automatic granting filters on school and tier. A homebrew spell with the wrong tier, or left as a cantrip by accident, will silently be offered to the wrong characters, or to no one.
:::

## Related pages

- [Item Activations & Effects](activations.md)
- [Rules Reference: Grants](../reference/rules-grants.md)
- [Advancement](../characters/advancement.md)
