---
title: "On Use Steps: Effects, Moves and Items"
---

# On Use Steps: Effects, Moves and Items

You add these steps on the **On use** sub-tab of an item's **Activation** tab, as the [Damage, Healing and Save steps](activation-steps.md). [The On use sub-tab](activations.md#the-on-use-sub-tab-the-step-tree) tells how the step tree works.

## Apply Effect

Puts an effect of the item, one with **Apply to the actor** off, on the card's targets or on the user, as set in **Who takes it**. A new entry makes an effect with the item's name. **Effect** picks another. The pen opens the [effect window](effects.md). Its **Details** tab has the conditions that the effect gives, such as Frightened, and its **Lasts Until** tab has the Lasts Until and the Escape. **Temp HP that it gives** links a Temporary Healing entry. The effect then gives those temp HP, and takes back what is left when it ends. **Move it gives** links a Move entry, which waits until the effect applies, such as the Wind move of Primordial Force.

An entry for **The creature that uses this** applies by itself when the item is used, while the Feature Effects automation setting is on. Set its **Applies** to **On a click** to make it wait for its **Apply to You** button. Use that when the player picks one of several entries, such as one element of Primordial Force. Under **On Hit**, **On Critical Hit** or **On Miss**, the entry applies only when the card has that outcome. A new use while the user has the effect keeps one copy.

An entry for **Every hero a player owns, and the user** needs no targets. It applies when the item is used, as an entry for the user does, or on its **Apply to Every Hero** button. A hero that the user does not own gets the effect through the GM, as a target does. Song of Rest uses it.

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

The card shows the **Direction**: away from or toward the feature's user, or any direction for Forced Movement. Nothing enforces the direction. An Apply Effect entry can give the move. Then the move waits for that effect (see [Apply Effect](#apply-effect)). Under **On Hit**, **On Critical Hit** or **On Miss**, the move is on the card only when the card has that outcome. A critical hit is also a hit. See [Running Combat](../gm/combat.md#forced-movement-and-moves-for-free).

::: details How the card words the move
**Show the distance as "up to"** sets how the card words the distance. It starts on for a move for free ("Can move up to 6 spaces for free.") and off for Forced Movement ("Pushed 2 spaces away from Grug."), as the rulebooks word them. Turn it on for a push or pull whose text says "up to". Turn it off for a move for free of a set distance. It changes only the words on the card.

The card leaves the direction out when only the user moves. A move for free that ignores difficult terrain says so. The rules give a push no particular shape.

**Text on the card** adds your words after the distance, for a limit the table checks, such as `in a straight line`. Every kind of move has it.
:::

::: details Teleports
For a Teleport, turn on **Only to places the creature can see** when the text says "to a place you can see". The outline of the range then leaves out the spaces behind walls that block sight. See [Teleports](../gm/combat.md#teleports).
:::

::: details Under a save, and with the automation off
**Each creature that fails** gives each failed save its own move, for that creature only. For **The targets**, the card does not know each target's save, so under a save it shows the distance for each target but does not watch the drag. Move the token by hand when the save calls for it.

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

With **Before the card**, a cancel in either window spends nothing. The first item spends its costs first. Then the second item is used, and then the first item rolls, in the new Form. A **Button on the card** works once, for the card's owner or a GM.

**Free of** sets what the second item does not spend. The action cost of both items is checked together, before anything is spent. **Gives no temp HP** takes out all temp HP of that use. **Not for the current form** leaves out the item that gave the creature's current form, so the step must start a different form. **Text on the card** is for what the table checks.

::: details More about the Use an Item step
- The step finds items by identifier. A chain that comes back to an item stops before anything is spent.
- With nothing to click, the second item is one line on the first card.
- The step is only at the root. It also runs with Feature Effects off.
- A button step that comes after a Save step in the list shows after the saves on the card, as the last line.
- **Cast a copy of a spell the creature does not have** casts a dragged compendium spell from a copy. The creature gets no new item. Its own spell of that name goes first.
- **A spell the player chooses** lists the spells that the creature knows, from the **Lowest tier** to the **Highest tier**, in place of the items. **Known schools only** and **Schools not cast this turn** shorten that list.
:::

## Summon Creature

Puts a creature on the map when the item is used. The step does not restate who controls the creature, what commanding it costs or what ends it: that lives on a [Summon](../reference/rules-grants.md) rule on the same item, so an author writes it once and the step just says *bring that in now*.

| Field | What it does |
| :--- | :--- |
| **Summon rule** | The identifier of the Summon rule to use. Leave empty when the item has only one. |
| **How many** | A number or formula, such as `@intelligence`. Empty brings in one. |
| **Text on the button** | What the card's button says. Empty uses "Summon Creature". |

The card gets a **Place** button rather than dropping the creature somewhere on its own. Where a summon stands is a decision, and several published summons turn on it, so the user clicks each square. Right-click gives up; a cast that placed nothing is not recorded.

Each use is tracked on its own, so casting the same spell twice gives two casts rather than one bigger one, and dismissing one leaves the other alone. If a cast would take you past the Summon rule's limit, the rule's **At the cap** setting decides: refuse it, replace your oldest cast, or ask you.

::: details Why the step names a rule instead of holding the creature
An item can have more than one Summon rule, and a step that named no rule on such an item would summon whichever happened to come first. It asks instead.
:::

## Related pages

- [On Use Steps: Rolls and Saves](activation-steps.md)
- [Item Activations & Effects](activations.md)
- [Effects](effects.md)
- [The Condition Box](../rules-builder/predicates.md)
