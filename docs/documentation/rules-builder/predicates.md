---
title: "The Condition Box"
---

# The Condition Box

Every rule has a Condition box, found under **Advanced** on the rule card, labelled **Applies when**. The Reroll, Change a Die, Primary Die Bonus and Attack Roll Mode rules show it in the form instead, labelled **Only while**. It answers one question: *when should this rule apply?*

An empty Condition box means **always**. Fill it in and the rule only applies while the character matches every requirement you list. That's how you build things like "+2 Armor, but only while unarmored" or "this feature only kicks in from level 5".

![A rule card with the Advanced section open, showing the "Applies when" Condition box with one row filled in](/images/documentation/charge-configuration-window-pool-card.png)

## How the system describes a character

Behind the scenes, the system constantly describes each character as a set of short descriptive tags. Each tag is a key and a value separated by a colon, for example `level:5`, `armor:unarmored`, or `class:berserker`. The Condition box works by checking whether the character's current tags satisfy your requirements.

These are the tag families that exist:

**Characters (player characters):**

| Tag | Meaning |
| :--- | :--- |
| `level:5` | Character level. |
| `class:berserker` | Each class, by its identifier (the item's name in lowercase with dashes, e.g. *The Cheat* → `the-cheat`). |
| `subclass:path-of-the-mountainheart` | Each subclass the character has taken, by its identifier (same lowercase-with-dashes convention as `class:`). |
| `ancestry:dwarf` | The character's ancestry, by identifier. |
| `background:soldier` | The character's background, by identifier. |
| `armor:equipped` / `armor:unarmored` | Whether the character is wearing anything that actually provides armor. Exactly one of these is always present. |
| `self:shield` / `self:noShield` | Whether the character has a shield equipped. A shield that is only carried counts as no shield. |
| `strength:3`, `dexterity:1`, `intelligence:0`, `will:4` | The character's current stat modifiers. Some rule types apply before stat modifiers are computed; the builder shows a warning when a condition on these tags cannot work for the chosen rule type. |
| `proficiency:armor:...`, `proficiency:weapon:...`, `proficiency:language:...` | Each proficiency the character has. |
| `self:emberChargePool:2` | How many charges a charge pool currently holds, one tag per pool, named after the pool's identifier. |
| `self:noEmberCharges` / `self:emberChargesMax` | Whether that pool is empty, and whether it is full. |
| `self:pool:ember` | The charge pool or dice pool with the identifier `ember` has at least 1 charge or die. |
| `feature:sneak-attack` | Each feature the character has, by its identifier (its name in lowercase with dashes). |

**All characters, NPCs, and monsters:**

| Tag | Meaning |
| :--- | :--- |
| `size:medium` | Size category: `tiny`, `small`, `medium`, `large`, `huge`, or `gargantuan`. Numeric comparisons understand this order, so "is at least `large`" works. |
| `disposition:hostile` | The token disposition: `friendly`, `neutral`, `hostile`, or `secret`. |
| `self:bloodied` | At or below half hit points (the Bloodied condition). |
| `self:dying` | Has the Dying condition. |
| `self:lastStand` | A solo or legendary monster at 0 HP (Last Stand). |
| `self:concentrating` | Has the Concentration condition. |
| `self:prone`, `self:distracted`, ... | Has this condition, by the condition's id. There is one tag for each condition on the creature, except Bloodied and Concentration, which have the tags above. A condition that includes other conditions also gives their tags. |
| `self:fullHp` | Currently at maximum hit points. |
| `self:size:small` | The creature's size category. |
| `self:transformed` | The creature is in a form. |
| `self:form:owl-shape` | The creature is in the form that an item gave, by the item's identifier. A form from the Transform window has no such tag. |
| `self:armor:none` | A hero who wears no armor, or a monster with no armor. Monsters also have `self:armor:medium` and `self:armor:heavy`. Heroes who wear armor have no armor tag. |
| `minion` / `solo-monster` | Present on minions and solo monsters respectively. |
| `enemiesAdjacent:2` / `enemiesAdjacent:most` | How many enemies are adjacent to the token, and whether this token has the most adjacent enemies. Only present when the adjacency tracking setting is enabled. |
| `spacesMovedThisTurn:0` | Spaces Moved This Turn: how far the creature has moved since its own turn began, counting Regular Movement (a move for free included) and Forced Movement. A Teleport or a Swap never counts. Present only for combatants in a started combat while the Movement Count automation toggle is on; outside those the tag is absent and no `min` or `max` test on it matches. In a started combat, `{ "spacesMovedThisTurn": { "max": 0 } }` reads "has not moved this turn" and `{ "min": 4 }` reads "after moving at least 4 spaces". |

**The item itself:** a rule also sees the tags of the item it sits on, such as `type:object`, `identifier:belt-of-giant-strength`, and for gear `objectType:armor` and each `property:...`. This mostly matters when you copy one rule between several items and want it to behave differently on some of them.

**The roll itself:** some saves have tags of their own. When an effect asks for a save to keep it, such as when a crit hits a creature that is Concentrating, the save has `save:keep`, and `save:keep:<condition>` for each condition of the effect, such as `save:keep:concentration`. A **Situational Roll Mode** that only these tags make apply starts ticked in the save window. *Unflinching* (Advantage on Concentration checks) is a Situational Roll Mode on Strength saves with the condition `save:keep:concentration`. A save rolled with the d20 button of a card has `save:from` and `save:from:<item>`. `<item>` is the item's identifier, or its name as a slug when it has no identifier, such as `save:from:confounding-pheromones`. A rule with that condition starts ticked on that save only.

::: info
A condition tag is there only while the creature has the condition on its token or sheet. The system does not know states that the table decides, such as "it cannot see you", unless someone gives the creature the condition.
:::

## Building requirements

Each row in the Condition box is one requirement: a tag key, a comparison, and a value. **Every row must match** for the rule to apply. The key field suggests tag keys that exist on characters in your world as you type.

The comparisons are:

- **is**: the character must have this exact tag. `armor` is `unarmored` matches the tag `armor:unarmored`.
- **is one of**: the tag's value must be any one of the values you list. This is your "or": `class` is one of `berserker`, `commander`.
- **is at least** / **is at most** / **is exactly** / **is between**: compare the number after the colon. `level` is at least `5` matches `level:5` and up.

There is no "not" comparison. For the states you'll usually want, the system provides opposite pairs instead: use `armor` is `unarmored` rather than "not wearing armor", and `self` is `noShield` rather than "no shield".

Below the rows, a live preview tells you where you stand: a note that there are no conditions and the rule always applies, "Currently matches the parent actor", or "Currently does not match the parent actor". The preview only appears when the item is on a character.

## Worked examples

**Only while unarmored** (a monk-style feature granting bonus Armor while wearing nothing):

- Key `armor` - **is** - `unarmored`

**Only from level 5** (a class feature that switches on at level 5):

- Key `level` - **is at least** - `5`

**Only while bloodied** (a trait that gets stronger below half HP):

- Key `self` - **is** - `bloodied`

**Only for large-or-bigger creatures** (a monster trait):

- Key `size` - **is at least** - `large`

**Only while a charge pool still has a charge** (an item whose pool identifier is `ember`):

- Key `self:emberChargePool` - **is at least** - `1`

The key suggestions only offer `self`, so type the full key yourself. This is how a "the first time each encounter" bonus is built: give the item a charge pool with a maximum of 1 that recovers at the start of an encounter, put this condition on the pool's consumer rule *and* on every rule that should only fire that first time. The first use sees the charge, applies the bonus, and spends it; later uses in the same encounter see an empty pool, so the bonus drops out and the item still works normally.

::: warning Put the condition on the consumer, not on the pool
A charge pool rule can carry a condition too, but a pool whose condition stops holding does not just hide: it is forgotten, and its current charges go with it. When the condition holds again the pool comes back full.

For a condition that only ever turns on once, like reaching a level, that never shows. For anything that can turn off again, like a toggle or a worn item, every flip hands the charges back. Condition the consumer and the rules that read the pool, and leave the pool itself unconditional, unless resetting it is what you want.
:::

Add several rows to combine requirements: a row for `level` is at least `5` *and* a row for `armor` is `unarmored` means both must hold.

## Conditions about the target

Everything above tests the character *carrying* the item. Some rule types can also test the other creature of an attack: the **Damage Bonus** rule has a separate **Target condition** box, checked against the target when the attack lands. The **Primary Die Bonus** rule has **Only when the target is**. The **Reroll** and **Change a Die** rules have **Only when the other creature is**: the target, or the one who rolled when the target uses the rule. They also have **Show the note only when**, for their note on the card. The **Defend Option** rule has **Only when the attacker is**: the creature that made the attack the hero Defends against, so `target:quarry` there means the hero's own quarry made the attack.

The target tags are `target:bloodied`, `target:concentrating`, and one tag for each other condition, such as `target:distracted`. In every field here except **Target condition**, `target:distracted` also counts a creature [next to an ally of the owner](../playing/conditions.md#distracted). The size and armor tags work too: `target:size:tiny`, `target:armor:none`. A creature that the owner marked with a **Mark Target** rule also has `target:<flag key>`, such as `target:quarry`, but only for the owner who marked it. A **Count All As Marked** rule gives every creature that tag for one kind of attack of its owner, as Hunter's Resolve does for melee attacks. **Only when the other creature is**, **Only when the target is** and **Show the note only when** also see the owner's own tags, such as `feature:supreme-execution`, so one test can say "the target is Distracted, or I have this feature". Write such an "or" with `$or` in the raw JSON view, for example `{ "$or": ["target:distracted", "feature:supreme-execution"] }`.

For example, a *Goblin Cleaver* axe that deals +2 damage to wounded enemies: add a Damage Bonus rule with **Bonus** `2`, and in **Target condition** a row with key `target` - **is** - `bloodied`.

## Debugging a condition that never matches

1. **Read the preview line.** Put the item on a test character and open the rule card. "Currently does not match" plus your rows tells you which requirement to suspect; "Conditions are incomplete" means a row is half-filled (often an empty key or value).
2. **Delete rows one at a time.** Because all rows must match, removing them one by one shows you exactly which row fails.
3. **Check the spelling.** Tags are exact: `armor` is `unarmoured` will never match `armor:unarmored`. Class, ancestry, and background values are the item name in lowercase with dashes.
4. **Check the comparison type.** "is" needs the exact text after the colon; use "is at least" and friends only for numeric values like `level`.
5. **Remember the basics.** The item must be on a character, gear must be equipped, and the rule must not be disabled; see the checklist in [Rules Builder Basics](index.md).

::: tip For power users
In the raw JSON view of a rule, the Condition box is stored in a field named `predicate`. If you run into that word, it simply means the contents of the Condition box. Raw JSON also supports nesting requirements with `$and` and `$or` for combinations the row editor can't express, e.g. `{ "$or": ["self:bloodied", { "level": { "min": 10 } }] }`.
:::

## Related pages

- [Rules Builder Basics](index.md)
- [Formulas & References](formulas.md)
- [Rules Reference: Triggers](../reference/rules-triggers.md)
- [Conditions Reference](../reference/conditions.md)
