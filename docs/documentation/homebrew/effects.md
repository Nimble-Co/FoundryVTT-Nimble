---
title: "Effects"
---

# Effects

An effect is something on a creature for a time, such as a condition, a change to its numbers from a spell, or a mark from a feature. Each effect has a window where you set what it does and how long it lasts. [Lasts Until, Stacks and Escape](lasts-until.md) tells how an effect ends. [Held Changes and Damage Each Turn](held-changes.md) covers an effect that changes a later attack or deals damage each turn.

## How an effect works

Each effect goes through the same steps. Here, Tessa casts True Strike on Grug.

**1. It goes on.** The card has an **Effects** part. An effect for the targets has an **Apply to Targets** button. An effect for the creature that uses the item goes on by itself. The line under the name says how long the effect lasts.

![Tessa's True Strike card: Grug is the target, and the Effects part has True Strike, until their next attack or the end of their next turn, with Apply to Targets](/images/documentation/effect-life-1-card.png)

**2. It shows on the sheet.** The **Effects** tab of the creature lists the effect and its Lasts Until.

![The Effects tab of Grug's sheet: True Strike, until your next attack, or until the end of your next turn](/images/documentation/effect-life-2-sheet.png)

**3. It ends.** The first moment in its Lasts Until ends it. When a roll or a use ends it, the system puts a line in the **Events** part at the bottom of that card. Here, Grug's attack used the advantage.

![Grug's Battleaxe card: advantage on the roll, and in Events, True Strike ended on Grug, this roll used it, with Undo](/images/documentation/effect-life-3-ended-line.png)

When nothing in chat ended it, such as at the end of a turn, the system posts one message for that moment, with a line for each effect that ended.

![The message for the end of Grug's turn: True Strike ended on Grug, until the end of your next turn, with Undo](/images/documentation/effect-life-4-moment.png)

**4. Undo puts it back.** **Undo** on the line puts the effect back on the creature, and the line then says "On Grug". The owner of the creature and the GM can use it. The effect keeps its old start, so it ends again at the next moment that matches.

![The same Battleaxe card after Undo: the line says On Grug](/images/documentation/effect-life-3b-undone.png)

A GM must be connected for an effect to end by itself.

## Open the effect window

On the character or NPC sheet, go to the **Effects** tab and click the pen at the end of the effect's row. The pen of an effect that an item keeps on, such as a passive effect of armor, opens the item instead, because you change the effect there. The pen of a condition opens the effect that gives it. A condition with no effect of its own on the creature, such as Bloodied or a condition that an item keeps on, has no pen. For an effect of an item, use the [Effects tab of the item](#item-effects).

The window has four tabs. An effect on an item also has **Form**, see [Transformation effects](#transformation-effects).

- **Details** has **Off** (its changes and rules do not apply), the **Conditions** that the effect gives, [Stacks](lasts-until.md#stacks), and the description. An effect on an item also has **Apply to the actor**, which gives the effect to the actor that has the item. When that is off, it has **Rule formulas read the creature that has it**.
- **Lasts Until** has the moments that end the effect, and its Escape.
- **Changes** has core changes to the data of the creature, one row each, with a key, a type, a value and a priority. The type **Multiply, round down** multiplies and rounds the result down, so a halved speed of 7 is 3. Core's **Multiply** rounds to the nearest number. An `@` reference in a value reads the creature that has the effect.
- **Rules** has the [Rules Builder](../rules-builder/index.md), the same as on an item. Its list leaves out the rule types that work only on an item, such as Grant Item.

::: details Multiply, round down, and what a rule formula reads
- **Multiply, round down** applies after every rule, so a halving also halves what a Speed Bonus or a granted speed adds. Two halvings from two effects both apply, so 7 becomes 3, then 1. To halve speed, give each movement type its own row: walk, fly, climb, swim and burrow. It works on a `token.` key too, such as `token.light.dim`.
- On the copy that a step puts on a creature, an `@` reference in a rule formula reads the creature that applied it, at the time it was applied. With **Rule formulas read the creature that has it** on, each formula reads the creature that has the copy, each time the rule works.
- `@stacks` always reads the creature that has the effect, and `@speed` the creature that moves. The Escape DC always reads the creature that applied it.
:::

Each field saves when you change it.

![The Details tab of an effect: State, and the Conditions with Invisible picked](/images/documentation/effect-window-conditions.png)

## Item effects

Every item sheet has an **Effects** tab, next to **Activation** or **Rules**. It has two lists, each with a **New effect** button:

- **Given when something uses them** lists the effects with **Apply to the actor** off. An [Apply Effect](activation-steps.md#apply-effect) step or a rule of the item gives a copy of one to a creature.
- **Always on while you have this item** lists the effects with **Apply to the actor** on. The creature that has the item has these effects.

Each row shows the Lasts Until of the effect and what uses it, such as "Used by: On use: Apply Effect", or "Nothing uses this effect.". The pen opens the effect window, and the trash button deletes the effect. When a step or a rule uses the effect, the confirm dialog names them, and the delete removes the effect from each of them.

A rule can also pick an effect of its item:

- The **Effect** of an Apply Condition rule. A copy of the effect goes on the creature in place of the bare condition.
- The **Effect** of a Mark Target rule. The marker gets the Lasts Until, changes and rules of the effect.
- The **Effect on the attacker** of a Defend Option rule.

The last option in the select is **New effect**, which makes an effect on the item and picks it. The pen opens the effect, and the line under the select shows its Lasts Until, as on an Apply Effect step.

### Build a state such as Rage

A state that a creature turns on, such as Rage, is an item effect. The creature is Raging while it has the effect.

1. On the item's **Effects** tab, click **New effect** under **Given when something uses them**. Set its name, its Lasts Until and what it does.
2. On the effect's **Rules** tab, add a **Tags** rule, such as `self:raging`, so that other rules can read the state. Add an **Empty pools at end** rule for each dice pool that empties when the state ends.
3. On **Activation → On use**, add an **Apply Effect** step. Set **Who takes it** to **The creature that uses this**, and pick the effect.

![The Effects tab of the Rage item: the Raging effect, its Lasts Until, and Used by: On use: Apply Effect](/images/documentation/item-effects-tab.png)

![The Apply Effect step of Rage on the On use tab: the effect Raging, and Who takes it set to The creature that uses this](/images/documentation/item-on-use-self-step.png)

When the creature uses the item, the effect goes on it. The row of the item on the sheet shows **Active** while the creature has an effect that the item gave. To end the state by hand, delete the effect on the **Effects** tab of the sheet. Another feature can change the state with a **Change an effect** rule, or use the item for free with a **Use an item for free** rule. See [Rules for effects and states](../rules-builder/index.md#rules-for-effects-and-states).

::: details Using the item again, and ending the state
- With the Feature Effects automation setting off, the card has an **Apply to You** button instead.
- A use while the effect is on keeps one copy, and the card says "Raging stays on Grug". A click on the row still uses the item.
- The confirm dialog of the delete has a line for each pool that empties, for example "Your Fury Dice are lost."
- When the item is removed from the creature, the effects that it gave the creature end too.
:::

## Transformation effects

An item effect can turn the creature that takes it into another creature, as the [Transform window](../core-concepts.md#transformations) does. The effect holds all the settings of the form, with no link to a preset. For an item that goes to other worlds, drag the creature from a compendium: an actor of one world is not in another.

Example: a Potion of Owl Shape that turns the drinker into an owl for 1 hour.

1. On the potion's **Effects** tab, click **New effect** under **Given when something uses them**. Name it, and on **Lasts Until** add 1 hour.
2. On the effect's **Form** tab, turn on **This effect is a transformation**. Drag the owl from the Actors sidebar or a compendium into the box.
3. Pick a preset. Its texts say "the actor", which is the creature that drinks the potion. **Advanced** has the same settings as the Transform window.
4. On **Activation → On use**, add an **Apply Effect** step for the creature that uses the potion, and pick the effect.

![The Form tab of an effect: the transformation is on, Which creature? is Always the same, the creature is an Owl, Keep HP and armor is the preset, and Add End transformation is on](/images/documentation/effect-form-tab.png)

The step can also go to the targets, or to each creature that fails a save. The card then says "On Tessa, now an Owl". A target that cannot change, such as one that is already transformed, gets a line in the **Events** part of the card, and the other targets still change.

### Which creature?

On the **Form** tab, **Which creature?** has three choices:

- **Always the same**: the creature in the box.
- **The player chooses**: a list. Drag in creatures, or a folder to add all the creatures in it and in its subfolders. At each use the player picks one in the use window, or in a small window when the item has no other window. Each row shows the creature's level, size, HP and speeds. A list with one creature asks nothing.
- **None**: no creature. Set the image, the size and the **Abilities** that the actor has while transformed. The actor keeps its own numbers, so there are no presets, and **Advanced** has only the keep groups and the end.

::: details More about transformation effects
- **Always keep** and **Never keep** under **Advanced** override the groups for one item. The system finds the item by its identifier.
- **More abilities** holds items that the actor has only in the form.
- With **Add End transformation** off, the form ends only with its effect, and Level Up is greyed.
- When the creature cannot be found, or the list is empty, the use is refused before anything is spent. A creature of the list that cannot be found is left out.
- All the targets of one use turn into the creature that the user picked. When something other than a use applies the effect, such as a rule, there is no pick, so a list with more than one creature is refused.
- A player can pick a creature whose sheet they cannot open.
- When the item rolls no dice, the button of its use window is **Transform**.
- With Feature Effects off, the card has an **Apply** button. A GM must be online to transform a target that the player does not own.
:::

### Features to choose

A form can give extra features that the player picks each time they transform, and that work only in that form. **Choose from** on the **Form** tab is **None** at first, and then there is nothing to fill in. This part only adds something. What the actor keeps of its own is set by the Keep boxes under **Advanced**.

- **A feature group**: the features of that group that the actor has, such as `chimeric-boon`. A new feature in the group shows up with no other change. A chosen feature gives its effects that are not always on, and they end with the form. A feature that the player did not pick gives nothing.
- **A list**: drag in items. The actor does not need to have them. Each chosen item is an item of the form until the form ends.

**How many** is the limit. The **More Features to Choose** rule adds to it, for a feature group, or for forms named by the identifier of their item. In the use window, the player ticks up to the limit. Fewer, or none, is fine.

::: details More about features to choose
- A quick use still opens a window when there is something to choose. Each new form gets a new choice.
- A chosen feature that is gone, or Unusable in the form, is left out when the form starts.
- When the form goes on other creatures, the user picks once from a list for all of them. A feature group asks nothing there, because each creature has its own features.
- Several More Features to Choose rules add up. The number is read when the use window opens.
- The Transform window has no features to choose.
:::

### A change of form

A transformed creature can use its own transformation item to change form. The current form ends with its own end settings, then the new form starts from the creature's own body. One use does both. Nothing is spent when the use is refused:

- The current form has no **End transformation**.
- The item is Unusable in the current form.

Another creature's transformation does not change a transformed creature, even when both have the same owner. The card gets a line for it, and the other targets still change. The Transform window also refuses a transformed actor.

The temp HP linked to the old form end with it. To keep them, turn on **Keep temp HP when the form changes** under **Advanced** on the old form's effect. They then belong to the new form and go when the transformation ends. Temp HP do not add up, so the new form's temp HP never stack on them.

If the new form cannot start after the old one ended, the creature is in its normal form, and the card says why.

### Rules that react to a form

**Use an Item for Free** and **Move for Free** have four triggers for forms:

- **You transform**: the first form starts.
- **You change form**: a change from one form to another. A change sends only this one.
- **You return to your normal form**: the form ends and no new form starts. Damage, 0 HP, a spell and time count.
- **You use End transformation**: the same end, when End transformation caused it. Both triggers are sent.

Two conditions can limit a rule to forms: `self:transformed`, and `self:form:<identifier>` with the identifier of the item that gave the form, such as `self:form:potion-of-owl-shape` for a Potion of Owl Shape. At an end, a rule reads the form that ends. A rule on the form's own effect or items still gets the end, so a form can give a teleport when it ends.

The line of the free use or the move goes on the card that caused the event. An end by hand makes a card only when a rule gives something to use.

::: details More about form rules
- An item's identifier comes from its name. After a rename, a condition with the old identifier no longer matches.
- A form from the Transform window has no form condition, but `self:transformed` works.
- Apply Condition has the same list of triggers as Use an Item for Free, but not the form triggers. The other rules with triggers do not have them either.
:::

## Related pages

- [Lasts Until, Stacks and Escape](lasts-until.md)
- [Held Changes and Damage Each Turn](held-changes.md)
- [Conditions](../playing/conditions.md)
- [Rules Builder](../rules-builder/index.md)
- [Item Activations & Effects](activations.md)
