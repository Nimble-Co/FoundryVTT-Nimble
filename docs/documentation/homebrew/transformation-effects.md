---
title: "Transformation Effects"
---

# Transformation Effects

An item effect can turn the creature that takes it into another creature, as the [Transform window](../transformations.md) does. The effect holds all the settings of the form, with no link to a preset. For an item that goes to other worlds, drag the creature from a compendium: an actor of one world is not in another.

Example: a Potion of Owl Shape that turns the drinker into an owl for 1 hour.

1. On the potion's **Effects** tab, click **New effect** under **Given when something uses them**. Name it, and on **Lasts Until** add 1 hour.
2. On the effect's **Form** tab, turn on **This effect is a transformation**. Drag the owl from the Actors sidebar or a compendium into the box.
3. Pick a preset. Its texts say "the actor", which is the creature that drinks the potion. **Advanced** has the same settings as the Transform window.
4. On **Activation → On use**, add an **Apply Effect** step for the creature that uses the potion, and pick the effect.

![The Form tab of an effect: the transformation is on, Which creature? is Always the same, the creature is an Owl, Keep HP and armor is the preset, and Add End transformation is on](/images/documentation/effect-form-tab.png)

The step can also go to the targets, or to each creature that fails a save. The card then says "On Tessa, now an Owl". A target that cannot change, such as one that is already transformed, gets a line in the **Events** part of the card, and the other targets still change.

## Which creature?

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

## Features to choose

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

## A change of form

A transformed creature can use its own transformation item to change form. The current form ends with its own end settings, then the new form starts from the creature's own body. One use does both. Nothing is spent when the use is refused:

- The current form has no **End transformation**.
- The item is Unusable in the current form.

Another creature's transformation does not change a transformed creature, even when both have the same owner. The card gets a line for it, and the other targets still change. The Transform window also refuses a transformed actor.

The temp HP linked to the old form end with it. To keep them, turn on **Keep temp HP when the form changes** under **Advanced** on the old form's effect. They then belong to the new form and go when the transformation ends. Temp HP do not add up, so the new form's temp HP never stack on them.

If the new form cannot start after the old one ended, the creature is in its normal form, and the card says why.

## Rules that react to a form

**Use an item for free** and **Move for Free** have four triggers for forms:

- **You transform**: the first form starts.
- **You change form**: a change from one form to another. A change sends only this one.
- **You return to your normal form**: the form ends and no new form starts. Damage, 0 HP, a spell and time count.
- **You use End transformation**: the same end, when End transformation caused it. Both triggers are sent.

Two conditions can limit a rule to forms: `self:transformed`, and `self:form:<identifier>` with the identifier of the item that gave the form, such as `self:form:potion-of-owl-shape` for a Potion of Owl Shape. At an end, a rule reads the form that ends. A rule on the form's own effect or items still gets the end, so a form can give a teleport when it ends.

The line of the free use or the move goes on the card that caused the event. An end by hand makes a card only when a rule gives something to use.

::: details More about form rules
- If an item's Identifier field is blank, its identifier comes from its name, and after a rename a condition with the old identifier no longer matches. Type an Identifier on the item to keep it.
- A form from the Transform window has no form condition, but `self:transformed` works.
- Apply Condition has the same list of triggers as Use an item for free, but not the form triggers. The other rules with triggers do not have them either.
:::

## Related pages

- [Effects](effects.md)
- [Lasts Until, Stacks and Escape](lasts-until.md)
- [Transformations](../transformations.md)
- [Rules Builder](../rules-builder/index.md)
