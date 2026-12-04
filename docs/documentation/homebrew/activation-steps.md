---
title: "On Use Steps"
---

# On Use Steps

You add these steps on the **On use** sub-tab of an item's **Activation** tab. [The On use sub-tab](activations.md#the-on-use-sub-tab-the-step-tree) tells how the step tree works.

## Damage

A damage entry has a **Roll Formula**, such as dice plus `@strength` or `@key`, and a **Damage Type**, such as fire or slashing. Pick **No type** for damage with no type, such as a monster's "6 damage". A Damage Bonus limited to a type does not add to it, and resistance, vulnerability and immunity do not apply. A Damage Bonus with no type limit still adds. Its **Target Disposition** dropdown (Any / Friendly / Neutral / Hostile / Secret) tells the chat card who the roll is for. It also has three switches: **Ignore Armor**, **Only Damage Hostile Actors** and **Roll Damage From Card**.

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

A damage entry has three outcome buckets: **On Critical Hit**, **On Hit** and **On Miss**. Each bucket can hold child entries: more damage, a damage outcome, healing, an Apply Effect, an End Conditions, a Move, a Wound, a saving throw, or a note.

- A **Damage Outcome** sets what the parent roll deals in that bucket, **Full Damage** or **Half Damage**. For example, the stock longsword has a Damage Outcome of Full Damage under On Hit. **Who Takes It** is the targets, or **The creature that uses this**, for damage such as a spell that hurts its caster on a miss. That damage gets a **Take the Damage** button. It uses the same roll and the user's own defenses.
- A **Note** is a text box on the chat card with a style of **General**, **Flavor**, **Reminder** or **Warning**.

::: details A crit card, and outcomes at every depth
A critical hit is also a hit, so a crit card shows the children of both **On Critical Hit** and **On Hit**. The Damage Outcome is the one exception. If both buckets hold one, only the On Critical Hit outcome applies. Two outcomes would apply the same roll two times.

A damage entry in a bucket can hold its own Damage Outcome, and the rule is the same at every depth. The roll shows once, through that outcome.
:::

::: details Damage that the user takes
The owner of the user or the GM clicks **Take the Damage**, once. It counts as taking damage, so rules that react to damage work, but it is not an attack: it does not trigger what reacts to an attack or a kill. The button waits while a roll on the card has a result to keep. If a reroll turns a miss into a hit, the button under On Miss goes away. A damage entry after the first that throws no dice, such as `(@cost.mana)d8` at 0 mana, does not roll and is not on the card.
:::

## Healing

A healing entry has a **Roll Formula**, a **Healing Type** (**Healing** or **Temporary Healing**), a **Who gets it?** choice, and a Target Disposition. **The one who uses it** gives the healing to the item's user with no target and no click. Set its **Applies** to **On a click** to make it wait for its **Apply Healing** button, as an Apply Effect entry can. On a consumable object, the healing potion bonus rules of the drinker add to the healing formula.

## Save

A save entry asks for a saving throw. Pick the **Save Type** (Strength, Dexterity, Intelligence or Will) and, if you want, a **Custom Save DC**, a number or a formula such as `12+@key`. The formula reads the creature that uses the item, at the time it uses the item. The card keeps that number, so a later change to the creature does not change it. When the field is empty, a hero uses `10+@key`, and a monster has no DC. When a creature rolls with the d20 button on the card, its save card shows the result against this DC, and the save has the [roll tags](../rules-builder/predicates.md) `save:from` and `save:from:<item>`.

For a DC of 10 or the damage the monster took, whichever is higher (a Stink Cloud, for example), use `max(10, @damageTaken)`. The GM uses the feature after the hit, and the card keeps that DC.

**Roll** gives the save advantage or disadvantage. It adds to the creature's own advantage and disadvantage, as any other source does. Turn on **Save again after each failed save** for a save that repeats until the creature succeeds. The card then has a row for each target with its results. After each failed save, On Failed Save happens, and the row's d20 button asks that creature's owner for the next save. No save rolls by itself. The repeats stop on a success, or when the user or the GM clicks the stop button. Write its text in **Stop Button**, such as "Can't Move Closer". Other players see the button but cannot use it.

::: details A failed save that changes to a success
A reroll or a changed result that makes a failed save a success counts as a success. That creature makes no more saves from the card, and a move from that failed save goes away if the token did not make it. A move that was made stays.
:::

A save entry has three sections:

- **Shared Rolls** holds damage that is rolled once and then split by the outcome. For "half on a save", add a damage entry here. Then put a **Damage Outcome** of Full Damage under On Failed Save, and one of Half Damage under On Passed Save.
- **On Failed Save** and **On Passed Save** are buckets for child entries: damage, healing, Apply Effect, End Conditions, Move or Wound entries, or notes.

## Apply Effect

Puts an effect of the item, one with **Apply to the actor** off, on the card's targets or on the user, as set in **Who takes it**. A new entry makes an effect with the item's name. **Effect** picks another. The pen opens the [effect window](effects.md). Its **Details** tab has the conditions that the effect gives, such as Frightened, and its **Lasts Until** tab has the Lasts Until and the Escape. **Temp HP that it gives** links a Temporary Healing entry. The effect then gives those temp HP, and takes back what is left when it ends. **Move it gives** links a Move entry, which waits until the effect applies, such as the Wind move of Primordial Force.

An entry for **The creature that uses this** applies by itself when the item is used, while the Feature Effects automation setting is on. Set its **Applies** to **On a click** to make it wait for its **Apply to You** button. Use that when the player picks one of several entries, such as one element of Primordial Force. Under **On Hit**, **On Critical Hit** or **On Miss**, the entry applies only when the card has that outcome. A new use while the user has the effect keeps one copy.

An entry for **The targets** waits for the **Apply to Targets** button. Under **On Failed Save**, **Each creature that fails** puts the effect by itself on each creature that fails its save from this card. Under **On Passed Save**, **Each creature that saves** does the same for each creature that saves. A reroll that changes the result takes the effect back, once. With Feature Effects off, the entry has the **Apply to Targets** button. To make a state such as Rage, see [Build a state such as Rage](effects.md#build-a-state-such-as-rage).

::: details A reroll that takes the effect back
The take-back also removes the "At N stacks" effect that the application gave. An older copy that the application replaced comes back. A move that the effect gives also goes, if the token did not make it.
:::

::: details The temp HP link
The link holds only while the temp HP are that effect's. It ends when the temp HP reach 0, when another effect or a potion gives new temp HP, or when someone types a higher number in the Temp HP plate. After that, the effect takes back nothing when it ends. An **Undo** of damage gives back temp HP that are still the effect's, so the link stays. For an effect that lasts as long as its temp HP, pick "they lose its temp HP" in its Lasts Until.
:::

## Move

Gives a creature a move for free, Forced Movement or a teleport. The card watches that creature's next drag. The drag counts as that movement, and the ruler shows how far the creature can go. There is nothing to click, and nothing stops a longer drag.

Choose the **Kind** (Move for free, Forced Movement or Teleport), **Who Moves** (the creature that uses the feature, the card's targets, or under **On Failed Save**, **Each creature that fails**), and the **Distance**, a formula that reads the data of the feature's user. For example, `@abilities.strength.mod` is their Strength modifier, `2` a fixed number, and `@speed` the walk speed of the creature that moves (`@speed / 2` half of it). The system works out the distance once, when the card posts, or when the effect that gives the move applies. **Distance by size** can override the formula for a size category (a push that moves Small creatures twice as far, for example). Turn on **Ignore difficult terrain** for a move for free that says so. Forced Movement and a teleport always ignore it.

For a Teleport, turn on **Only to places the creature can see** when the text says "to a place you can see". The outline of the range then leaves out the spaces behind walls that block sight. **Text on the card** adds your words after the distance, for a limit the table checks, such as `in a straight line`. Every kind of move has it. See [Teleports](../gm/combat.md#teleports).

The card shows the **Direction**: away from or toward the feature's user, or any direction for Forced Movement. Nothing enforces the direction. An Apply Effect entry can give the move. Then the move waits for that effect (see [Apply Effect](#apply-effect)). Under **On Hit**, **On Critical Hit** or **On Miss**, the move is on the card only when the card has that outcome. A critical hit is also a hit. See [Running Combat](../gm/combat.md#forced-movement-and-moves-for-free).

::: details How the card words the move
**Show the distance as "up to"** sets how the card words the distance. It starts on for a move for free ("Can move up to 6 spaces for free.") and off for Forced Movement ("Pushed 2 spaces away from Grug."), as the rulebooks word them. Turn it on for a push or pull whose text says "up to". Turn it off for a move for free of a set distance. It changes only the words on the card.

The card leaves the direction out when only the user moves. A move for free that ignores difficult terrain says so. The rules give a push no particular shape.
:::

::: details Under a save, and with the automation off
**Each creature that fails** gives a move to each creature that fails its save from the card, and only to that creature. A save that repeats gives a new move for each failed save. For **The targets**, the card does not know each target's save. So under **On Failed Save** or **On Passed Save**, it shows the distance for each target but does not watch the drag. Move the token by hand when the save calls for it.

With the Pushes, Pulls and Moves for Free automation toggle off, the card shows the distance as text and you drag the token as usual.
:::

## Wound

Gives **Wounds** (1 or more) to the card's targets or to the user (**Who takes them**), for a hazard such as "suffer 1 Wound". An entry for the targets waits for the **Apply to Targets** button. An entry for **The creature that uses this** gives its Wounds by itself when the item is used, while the Feature Effects automation setting is on, as an Apply Effect entry does. Under **On Failed Save** or **On Passed Save**, it keeps its button.

For a monster whose attacks also Wound, use the **Wounds** field of an [Apply Condition](../reference/rules-triggers.md#apply-condition) rule in place of a step.

::: details More about the Wound step
- A Wound goes up to the max of the track and no further. Monsters have no Wound track. For a monster, the card says "Kobold has no Wounds", and nothing changes.
- The card's author and the GM see the button. A player's click on a creature they do not own goes through the GM, so a GM must be online.
- The row has no Undo. Take a Wound back on the sheet.
:::

## End Conditions

Ends conditions on the user or on the card's targets (**Who it helps**). **Ends** is **Every negative condition** (see [Negative conditions](../playing/conditions.md#negative-conditions)) or **These conditions**, with a toggle for each condition. A listed condition also ends a condition that counts as it, so listing Incapacitated ends Stunned. The step ends the whole effect that gives the condition, with its other changes. An effect with Poisoned and -1 speed ends as one.

An entry for **The creature that uses this** runs by itself when the item is used, while the Feature Effects automation setting is on. An entry for the targets waits for its **Apply to Targets** button. Each ended effect gets a line with **Undo** in the Events strip of the card. The row then says "Ended on" and the names, or "Nothing to end on" a creature.

::: details More about the End Conditions step
- It ends only the creature's own effects. An effect of an item that is always on stays.
- A player's click goes through the GM, so a GM must be online. With no GM, nothing ends and the button stays.
:::

## Pool

An advanced entry that changes a dice pool or a charge pool when the item is used. Pick the **Pool Type** (Dice Pool or Charge Pool) and an **Action** (Roll Die, Roll Pool, Fill Count, Clear or Maximize Lowest Die), and give the pool's identifier and a value. With the **Predicate (JSON)** field, the entry applies only when a condition test passes. It uses the same syntax as [the Condition box](../rules-builder/predicates.md), for example `{ "level": { "min": 5 } }`. Rules create the pools themselves. See the [resources reference](../reference/rules-resource.md).

**Maximize Lowest Die** raises the lowest **Value** dice in a dice pool to the die's highest face. When there is nothing to raise (an empty pool, or every die already at maximum), the card says so. It needs no player input, so it fits a feature that always maximizes. When the rules text lets the player choose which die, use a Dice Consumer rule with its selection outcome set to `maximize` instead. That opens the choice step under the item's row on the sheet, where the player picks. See the [resources reference](../reference/rules-resource.md).

A pool entry works only when the use goes ahead, so an item that needs a charge it has run out of changes nothing.

## Use an Item

Uses another item of the same creature, such as a feature that turns you into a beast before its card. Drag one or more items into **Item**. The player picks from those the creature has and can use now. With none, the use stops.

With **Before the card**, a cancel in either window spends nothing. The first item pays, the second is used, then the first rolls in the new Form. A **Button on the card** works once, for the card's owner or a GM.

**Free of** sets what the second item does not spend. The actions of both are checked once. **Gives no temp HP** takes out all temp HP of that use. **Not for the current form** leaves out the item that gave the creature's current form, so the step must start a different form. **Text on the card** is for what the table checks.

::: details More about the Use an Item step
- The step finds items by identifier. A chain that comes back to an item stops before anything is spent.
- With nothing to click, the second item is one line on the first card.
- The step is only at the root. It also runs with Feature Effects off.
:::

## Related pages

- [Item Activations & Effects](activations.md)
- [Effects](effects.md)
- [The Condition Box](../rules-builder/predicates.md)
- [Dice & Chat](../playing/dice-and-chat.md)
