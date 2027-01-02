---
title: "Leveling Up"
---

# Leveling Up

When your character gains a level, the sheet does the bookkeeping for you. Your class hands you your features as you level. The level up dialog collects the few decisions that are actually yours to make, then applies everything at once.

## Starting a level up

Click **Level Up** at the bottom of the rail. You do not need edit mode. The button is off if the character has no class or is already level 20.

![The level up dialog showing the HP increase choice and skill point section](/images/documentation/levelup-dialog.png)

## What the dialog asks

The dialog title shows the jump you're making (for example, "Level Up (2 → 3)"). Depending on the level, you'll see some or all of these sections:

When the GM turns **Multiclassing** on, the dialog asks which class gains the level before anything else. Pick a class you already have, or a new one. A new class starts at level 1: you get that class's level 1 features, its equipment proficiencies, and one hit die of its size. The hit point roll is that die. It does not grant the class's starting hit points or its starting gear. Saving throws follow the class with the strictly highest level. When two classes share that level, your saves stay as they are. With the setting off, this choice is absent and your class gains the level as usual.

- **HP Increase.** Your hit die is shown (including any die size bonuses from features). Choose **Roll Hit Dice** (the die is rolled with advantage and your maximum HP goes up by the result) or **Take Average** for the fixed value shown on the button. Either way, your current HP rises by the same amount and you gain one hit die.
- **Ability score increase.** At levels where your class grants a stat increase, pick the ability (or abilities, when the class offers two) to raise.
- **Skill points.** Assign exactly one new skill point. You may also move one existing point from one skill to another at the same time. No skill can go above 12 points.
- **Subclass.** When leveling to 3, choose your subclass. Its features arrive along with the level. Some subclasses also ask for a choice there, such as the companion size of a Beastmaster, and only the chosen features are added. An option can replace features you already have. Reverting the level puts them back. A later subclass feature can ask for picks too, such as Master of Forms (2) at level 15.
- **Class features.** Features your class grants at the new level are listed and added automatically; if the class offers a choice at this level, pick from the options shown. A feature you have can change what a choice offers. For example, a Spellblade chooses a Commander's Order where a Commander chooses a Combat Tactic or a weapon mastery, and adds the tier 1 spell of Arcane Command to the sheet by hand. When two choices at one level offer the same options, an option you pick in one is not offered in the other. Unpick it to offer it again. A choice with nothing left to offer says so and does not stop the level up. If a feature changed that choice, the line names the feature, so you can read what else it lets you take and add it by hand.
- **Spells.** New spells arrive automatically, or you pick spell schools or individual spells, depending on what your class grants at this level.
- **Epic boon.** When leveling to 19, choose an epic boon.

The submit button stays disabled until every required selection is complete. Hover it to see what's still missing.

::: details A subclass dragged onto the sheet
You can also drag a subclass from a compendium onto a hero, for example a story-based subclass that a campaign calls for. The hero gets the subclass features of each level from 3 up to their level, as a level up gives them. A hero below level 3 gets no features yet, and the level up to 3 gives them without a new subclass choice. A hero without the subclass's class gets the subclass but no features. A feature that asks for a choice, such as the companion of a Beastmaster, is not added, and neither are the spells that subclass features give. Add those by hand.

If the hero already has a subclass of that class, the sheet asks before it replaces it. The old subclass goes, together with the features that your levels got from it. Features that you added by hand stay. Reverting a level later takes back the features of that level, as it does after a level up.
:::

## The summary chat card

Completing a level up posts a "Level Up Summary" card to chat showing the level jump and your HP increase, labelled either "Rolled" (with the dice available to inspect) or "Chose Average".

## Leveling down: the undo button

The **Revert Last Level Up** button (the undo arrow next to **Level Up**) walks back your most recent level up. The system keeps a history of every level up, so the confirmation window can show you exactly what will be reverted: the HP and hit die you gained, skill and ability increases, and any features, spells, boons, and the subclass that the level granted.

::: warning One step at a time
Reverting only undoes the most recent level up. To go back several levels, revert repeatedly. The button shows only in edit mode, and only when there is a level up history to revert. For example, it does not show on a character whose level was set by hand rather than through the dialog.
:::

::: info Manual edits are not tracked
Only changes made through the level up dialog, or by a subclass dragged onto the sheet, are recorded in the history. Items you added or numbers you edited by hand are untouched by a revert.
:::

::: details Levels gained before the subclass was recorded
A level gained in an older version of the system did not record its subclass. Reverting such a level to level 2 removes every subclass the hero has, including one you added by hand.
:::

## Related pages

- [The Character Sheet](character-sheet.md)
- [Creating a Character](creation.md)
- [Rest & Recovery](../playing/rest-and-recovery.md)
