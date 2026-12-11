---
title: "Classes, Subclasses, Ancestries, Backgrounds & Boons"
---

# Classes, Subclasses, Ancestries, Backgrounds & Boons

Five item types shape what a character *is*. Here is what each one contributes the moment it lands on a character sheet:

| Type | What it contributes when dropped on a character |
| :--- | :--- |
| **Ancestry** | Traits, delivered as rules. A character has exactly one: dropping a new ancestry automatically removes the old one. |
| **Background** | A description plus any rules you attach. Also one per character, replaced automatically. |
| **Boon** | A minor, major, or epic perk: description plus rules. Characters can hold several. |
| **Class** | The starting class at level 1, with its starting HP and one hit die. It also sets what the character gains at each level up. Only one class can be dropped on a character. Use the character creator to get the level 1 features too. With Multiclassing on, a further class is added from the level up dialog, not by dropping a class item. |
| **Subclass** | The subclass itself. The level up window adds each of its features at the levels in **Gained At Levels**. |

The common thread: ancestries, backgrounds, boons, classes, and subclasses all carry a **Rules** tab, and rules are how they actually change the character. If you have not read [Rules Builder Basics](../rules-builder/index.md) yet, start there.

## Worked example: the Mirefolk ancestry

The simplest full homebrew loop is an ancestry with one trait. Build **Mirefolk**, swamp-dwellers who are hard to put down:

1. In the **Items** sidebar, click **Create Item**, name it *Mirefolk*, and pick the **Ancestry** type.
2. On the **Description** tab, write the trait the way players should read it: "*Marsh-born.* +1 max Wounds."
3. On the **Config** tab you will find an **Identifier** field and an **Exotic Ancestry** switch. Turn it on if this ancestry belongs with the rare options rather than the common ones.
4. On the **Rules** tab, click **Open Rules Builder** and add a **Maximum Wounds** rule: label it `Marsh-born`, value `1`.
5. Drop the ancestry onto a test character and watch their maximum wounds go up by one. Drop a different ancestry on the same character and Mirefolk removes itself.

This is exactly how the compendium does it: the Dwarf ancestry's "Stout" trait is four rules: +1 max wounds, +2 max hit dice, −1 speed, and a Dwarvish language grant.

![The Mirefolk ancestry's Rules tab showing the Maximum Wounds rule card](/images/documentation/mirefolk-rules-tab.png)

## Backgrounds and boons

Both are the same recipe as the ancestry, minus the trait complexity:

- A **Background** is often pure description. The compendium's *What? I've Been Around* is just a paragraph with an inline dice roll in it, and no rules at all. Add rules only when the background mechanically changes the character.
- A **Boon** has one extra field on its Config tab: the **Boon Type** (**Minor**, **Major**, or **Epic**). Compendium boons show the pattern: *Fiery* (minor) is a single damage-bonus rule adding 1 fire damage; *Lionhearted* (major) carries an armor-class rule. Boons are handed out in play, so they are a favorite vehicle for one-off rewards.

Descriptions on all of these support [inline roll buttons](enrichers.md).

## Subclasses

[Make a Subclass](subclasses.md) shows how to add a subclass and its features. It also covers how to link features again after a rename.

## Classes

Each guide has an example from start to finish:

- [Make a Class](classes.md) makes a new class. It also covers the **Config** tab, spell tiers, shared features, and how to use your class in another world.
- [Make a Class Feature](class-features.md) adds a feature or a choice to any class, including an official one.

## Related pages

- [Make a Class](classes.md)
- [Make a Subclass](subclasses.md)
- [Make a Class Feature](class-features.md)
- [Rules Builder Basics](../rules-builder/index.md)
- [Advancement](../characters/advancement.md)
- [Rules Reference: Grants](../reference/rules-grants.md)
