---
title: "On Use Steps: Rolls and Saves"
---

# On Use Steps: Rolls and Saves

You add these steps on the **On use** sub-tab of an item's **Activation** tab. [The On use sub-tab](activations.md#the-on-use-sub-tab-the-step-tree) tells how the step tree works. This page has the Damage, Healing and Save steps. [Effects, Moves and Items](activation-steps-effects.md) has the others.

## Damage

A damage entry has a **Roll Formula**, such as dice plus `@strength` or `@key`, and a **Damage Type**, such as fire or slashing. Pick **No type** for damage with no type, such as a monster's "6 damage". Its **Target Disposition** dropdown (Any / Friendly / Neutral / Hostile / Secret) tells the chat card who the roll is for. It also has three switches: **Ignore Armor**, **Only Damage Hostile Actors** and **Roll Damage From Card**.

::: details No type
A Damage Bonus limited to a type does not add to damage with no type, and resistance, vulnerability and immunity do not apply. A Damage Bonus with no type limit still adds.
:::

::: details Target Disposition Any, and no choice
**Any** means no preference, so the Apply Damage button gets no hint about the targets. Picking Any is still a choice. The entry then keeps its own box on the chat card, even when nothing else shows its roll. If you leave the dropdown alone, a damage entry with no outcome child under On Hit shows on a miss only.
:::

**Roll Damage From Card** is for damage that comes later than the use itself, such as a trap that springs on the next creature to step adjacent. The card posts with no damage roll and a **Roll Damage** button in its place.

::: details Who rolls it, and where it shows
The author of the card and the GM can click **Roll Damage**. The roll then works like any other damage roll. Only top-level damage entries have the switch, because damage under an outcome already waits for that outcome. Can Miss and Can Crit still apply to the later roll.
:::

**Divides With the Dice** is on top-level damage entries after the first. It marks damage for all the dice of the first entry, such as DEX for each die. When a Divide Dice rule lets the player divide those dice among the targets, each target takes its part of this damage, rounded down.

The first damage entry in the list is the attack roll. Only it has the **Can Miss** and **Can Crit** switches, and its result decides whether the card reads as a hit, a miss or a critical hit.

::: info When crits are suppressed
Even with Can Crit on, some attacks never crit: template (AoE) attacks, attacks by minions and flunkies, and attacks with a weapon whose type the wielder is not proficient with.
:::

A damage entry has three outcome buckets: **On Critical Hit**, **On Hit** and **On Miss**. Each bucket can hold child entries: more damage, a damage outcome, healing, an [Apply Effect](activation-steps-effects.md#apply-effect), an [End Conditions](activation-steps-effects.md#end-conditions), a [Move](activation-steps-effects.md#move), a [Wound](activation-steps-effects.md#wound), a saving throw, or a note.

- A **Damage Outcome** sets what the parent roll deals in that bucket, **Full Damage** or **Half Damage**. For example, the stock longsword has a Damage Outcome of Full Damage under On Hit. **Who Takes It** is the targets, or **The creature that uses this**.
- A **Note** is a text box on the chat card with a style of **General**, **Flavor**, **Reminder** or **Warning**.

::: details A crit card, and outcomes at every depth
A critical hit is also a hit, so a crit card shows the children of both **On Critical Hit** and **On Hit**. The Damage Outcome is the one exception. If both buckets hold one, only the On Critical Hit outcome applies. Two outcomes would apply the same roll two times.

A damage entry in a bucket can hold its own Damage Outcome, and the rule is the same at every depth. The roll shows once, through that outcome.
:::

::: details Damage that the user takes
**The creature that uses this** under **Who Takes It** is for damage such as a spell that hurts its caster on a miss. That damage gets a **Take the Damage** button. It uses the same roll and the user's own defenses. The owner of the user or the GM clicks **Take the Damage**, once. It counts as taking damage, so rules that react to damage work, but it is not an attack: it does not trigger what reacts to an attack or a kill. The button waits while a roll on the card has a result to keep. If a reroll turns a miss into a hit, the button under On Miss goes away. A damage entry after the first that throws no dice, such as `(@cost.mana)d8` at 0 mana, does not roll and is not on the card.
:::

## Healing

A healing entry has a **Roll Formula**, a **Healing Type** (**Healing**, **Temporary Healing** or **Set HP to**), a **Who gets it?** choice, and a Target Disposition. **The one who uses it** gives the healing to the item's user with no target and no click. Set its **Applies** to **On a click** to make it wait for its **Apply Healing** button, as an [Apply Effect](activation-steps-effects.md#apply-effect) entry can. On a consumable object, the healing potion bonus rules of the drinker add to the healing formula, but not to a **Set HP to** formula.

**Set HP to** makes the user's HP the value of the formula, but not more than their max HP. A value below the HP lowers it, and a value of 0 sets the HP to 0. This entry always goes to the user, so it has no **Who gets it?** choice. The card shows the HP before and after, as for a heal. For example, I Can Do This ALL DAY! sets the HP to `@cost.hitDiceRoll`, the sum that its spent Hit Dice rolled.

## Save

A save entry asks for a saving throw. Pick the **Save Type** (Strength, Dexterity, Intelligence or Will) and, if you want, a **Custom Save DC**, a number or a formula such as `12+@key`. The formula reads the creature that uses the item, at the time it uses the item. The card keeps that number, so a later change to the creature does not change it. When the field is empty, a hero uses `10+@key`, and a monster has no DC. When a creature rolls with the d20 button on the card, its save card shows the result against this DC, and the save has the [roll tags](../rules-builder/predicates.md) `save:from` and `save:from:<item>`.

For a DC of 10 or the damage the monster took, whichever is higher (a Stink Cloud, for example), use `max(10, @damageTaken)`. The GM uses the feature after the hit, and the card keeps that DC.

**Roll** gives the save advantage or disadvantage, added to the creature's own. **Save again after each failed save** repeats the save until the creature succeeds. The card then has a row for each target with its results and a d20 button for the next save. On Failed Save happens after each failure. The repeats stop on a success, or when the user or the GM clicks the button named in **Stop Button**, such as "Can't Move Closer".

::: details More about saves that repeat
No save rolls by itself: the creature's owner or the GM clicks the d20 button. Other players see the stop button but cannot use it. A reroll or a changed result that makes a failed save a success counts as a success. That creature makes no more saves from the card, and a move from that failed save goes away if the token did not make it.
:::

A save entry has three sections:

- **Shared Rolls** holds damage that is rolled once and then split by the outcome. For "half on a save", add a damage entry here. Then put a **Damage Outcome** of Full Damage under On Failed Save, and one of Half Damage under On Passed Save.
- **On Failed Save** and **On Passed Save** are buckets for child entries: damage, healing, Apply Effect, End Conditions, Move or Wound entries, or notes.

## Related pages

- [On Use Steps: Effects, Moves and Items](activation-steps-effects.md)
- [Item Activations & Effects](activations.md)
- [The Condition Box](../rules-builder/predicates.md)
- [Dice & Chat](../playing/dice-and-chat.md)
