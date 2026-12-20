---
title: "Make a Class"
---

# Make a Class

This guide makes a new class called **Warden**. It has a level 1 feature and a choice between two stances.

To add to an official class instead, you do not need a new class. Use [Make a Class Feature](class-features.md) or [Make a Subclass](subclasses.md).

## Create the class

1. In the **Items** sidebar, click **Create Item**.
2. Set **Name** to *Warden* and **Type** to **Class**, then click **Create Item**.
3. On the **Description** tab, write what players read when they choose the class.

![The Create Item window, with the name Warden and the type Class](/images/documentation/homebrew-class-create.png)

**Choose the final name before you add features or subclasses.** They link to the class by name. See [Names and Identifiers](#names-and-identifiers).

## Set it up

On the **Config** tab, set these fields for the Warden:

- **Key Stats**: **Strength** and **Will**
- **Advantage Save**: **Strength**
- **Disadvantage Save**: **Dexterity**
- **Hit Die Size**: **d10**

Lower on the tab, add the armor and weapons that the class can use. A character can't crit with a weapon type that its class does not list. [The Config tab](#the-config-tab) explains the other fields.

![The Warden's Config tab, with its Identifier, Key Stats, saves and hit die](/images/documentation/homebrew-class-config.png)

## Add its features

1. On the **Progression** tab, click **+** on the level 1 row. Name the new feature *Rooted Guard*, and write its description.
2. Scroll down to **Feature Choices** and click **+**. Name the new feature *Stone Stance*.
3. On its **Config** tab, set **Group Identifier** to `warden-stances`. Players see this as the heading **Warden Stances**. **Gained At Levels** is already `1`.
4. Back on the **Progression** tab, click **+** on **Warden Stances**. Name the new feature *River Stance*.
5. Do the same for the other levels, then [add the subclasses](subclasses.md).

![The Warden's Progression tab. Level 1 shows Rooted Guard and the Warden Stances choice](/images/documentation/class-progression-tab.png)

The **Progression** tab already shows the levels with stat increases, subclass features and an epic boon. These levels are the same for every class. [Make a Class Feature](class-features.md) explains rules, activations and choices.

## Check it in play

In the **Actors** sidebar, click **Create Actor**, then make a character and choose **Warden**. **Rooted Guard** and the choice between the two stances show under **Class Features**. If the class needs to give spells, [check its spell tiers](#spell-grants-unlock-spell-tiers) too.

![The character creator with Warden chosen. It shows Rooted Guard and the Warden Stances choice](/images/documentation/homebrew-class-creator.png)

Use the creator for this check. If you drag the class onto a character instead, they get the class and its starting HP, but not its level 1 features.

## Names and Identifiers

Subclasses and features use the **Identifier** to find their class. It is on the class's **Config** tab.

If the field is blank, the Identifier comes from the name, in lowercase with dashes. For example, *The Cheat* becomes `the-cheat`. Other symbols also separate words, so *Fire/Ice* becomes `fire-ice`, but `+` and `&` become `plus` and `and`. The field shows this value in grey. You can also type your own Identifier. It stays the same when you rename the class.

**To rename a class safely,** type its current Identifier into the field first. Then rename it. Its subclasses, features and characters stay linked.

If the field is blank, a new name gives a new Identifier. **Do not rename such a class when characters already use it.** Each character keeps a copy with the old name. After you link the features to the new name, those characters no longer get them. If you rename their copies too, they can't level down from the levels they already have.

If you renamed a class with a blank field before any character used it, its subclasses and features still use the old Identifier, so they no longer show. To link them again:

1. On the class's **Config** tab, copy its new **Identifier**.
2. On the **Config** tab of each feature with the old Identifier, including subclass features, paste the new one into **Class Identifier**. On [shared features](#share-features-between-classes), leave it blank.
3. On each subclass's **Config** tab, paste it into **Parent Class**.

You do not need to change **Group Identifier**, even if it starts with the old Identifier.

A copy of an official class with the same name uses the official features and subclasses. With a new name, it has none. To add to an official class, [use the original](class-features.md#add-the-feature). You do not need a copy.

## Use it in another world

A compendium that you make inside a world only works in that world. To use a class in other worlds, put it in a module. Foundry can make one for you.

**Make the module:**

1. Go to the Foundry setup screen. On the **Add-on Modules** tab, click **Create Module**.
2. Give it a title and an identifier, such as *My Homebrew* and `my-homebrew`.
3. On the **Compendium Packs** tab, click **Add Compendium Pack**. Give it a label and a name.
4. Set **Document Type** to **Item** and **Required System** to **Nimble**. Click **Create Module**.

**Fill it:**

1. Open the world that has your class. In the **Game Settings** sidebar tab, click **Module Management**, turn on your module and save.
2. In the **Compendium Packs** sidebar tab, right-click your compendium and click **Unlock**. Then open it.
3. From the **Items** sidebar, drag in the class, its subclasses and **all their features**. Each one is a separate item.
4. Check that everything is in the compendium. In this world, the creator now shows the class twice: once from the world and once from the compendium. Use only one of them here:
   - If characters in this world already use the class, keep the world items and turn the module off again. If you delete the items, these characters can be asked to make their feature choices again.
   - If no characters use it, you can delete the world items.

In each other world, turn on the module. The creator and the level up window find the class there.

## The Config tab

Each character keeps their own copy of the class. If you change this tab later, make the same change on each character. On the character's **Features** tab, click the edit button next to the class to open their copy.

- **Identifier** comes from the name, or you can type one. See [Names and Identifiers](#names-and-identifiers).
- **Class Complexity** shows players how complex the class is, from 1 to 3.
- **Key Stats** are the main stats of the class. In formulas, `@key` uses the highest one.
- **Advantage Save** and **Disadvantage Save** set the saves that the class is good and bad at.
- **Hit Die Size** goes from d4 to d12. It also sets the starting HP.
- **Mana Formula** gives the class mana. It can use values such as `@level` and the stats. Leave it blank for a class with no mana. **Mana Recovery** sets when mana comes back. A class also needs [spell grants](#spell-grants-unlock-spell-tiers) to cast tiered spells.
- **Spellcasting** lets the class spend something other than mana. See [Cast with a charge pool](#cast-with-a-charge-pool).
- **Armor Proficiencies** and **Weapon Proficiencies** set the armor and weapons that the class can use.
- **Feature Groups** let classes share features. See [Share features between classes](#share-features-between-classes).

### Cast with a charge pool

By default, a spell costs mana equal to its tier. To spend charges instead, type the pool's Identifier in **Spell Cost Pool** and set **Cost Per Cast**. [Limit its uses](class-features.md#limit-its-uses) shows how to make a charge pool and set its Identifier. Every tier then costs the same, so this class can only upcast if it also turns on **Cast at Highest Tier**.

**Casting Beyond the Pool** sets what happens when the pool is empty. The cast can fail, or the character can cast the spell with a consequence. **Consequence Stops After Level** is the last level in this class when the system applies that consequence. Levels in other classes do not count.

With **Cast at Highest Tier**, the class casts each tiered spell that scales at the highest unlocked tier. A spell that does not scale is cast at its own tier.

::: details Upcast Choice spells
With **Cast at Highest Tier**, an Upcast Choice spell still opens the cast window, even if the sheet skips it for other spells. The tier is fixed, but the player still chooses the enhancement.
:::

### Share features between classes

Use a Feature Group when two or more classes get the same features.

1. On each class's **Config** tab, add the same name under **Feature Groups**, such as `shared-tricks`.
2. On each feature's **Config** tab, set **Group Identifier** to that name and **leave Class Identifier blank**. Set **Gained At Levels**.

Players choose a feature from the group at each of those levels. To give every feature in the group without a choice, use a name that ends in `-progression`.

## Spell grants unlock spell tiers

Mana alone does not let a character cast tiered spells. A **Grant Spells** rule with a level condition does. For example, a rule that needs level 5 or higher unlocks its spell tiers at level 5. The character can cast up to the highest tier unlocked by these rules. You can put the rule on a class, subclass or class feature.

A Grant Spells rule with no level condition still gives its spells, but it does not unlock a tier. If none of the rules on a character unlock a tier, that character can't cast tiered spells.

A rule with a level condition and no schools or specific spells unlocks its tiers and gives no spell. Use it when the player picks their spells by hand. For example, the Spellblade's Deep Knowledge has a rule with **Tiers** `1` that needs level 3, and one more for each tier up to tier 4 at level 15.

::: details Use the schools that the character knows
To use the schools that a character already knows, add **Known** to the rule's schools. This includes schools from their features' Grant Spells rules and schools that the player chose with **Selection mode** `selectSchool`. Use `selectSpell` with **Known** to ask for spells from each school they know.

The creator and level up window save the player's choice in **Chosen schools**. A GM can change it in the Rules Builder.
:::

## If it does not show

- **A feature is missing.** See the checks for [class features](class-features.md#if-it-does-not-show) and [subclasses](subclasses.md#if-it-does-not-show).
- **Everything is missing after a rename.** [Names and Identifiers](#names-and-identifiers) explains what to do.
- **A shared feature is missing.** The class must list the group under **Feature Groups**. On the feature, **Group Identifier** must match that name, and **Class Identifier** must be blank. If a character already had the class, also add the group to [their copy](#the-config-tab).
- **You see the class twice, or "found in 2 places".** There are copies in the world and in a compendium. Step 4 of **Fill it** in [Use it in another world](#use-it-in-another-world) explains what to do.
- **The class is missing in another world.** Turn on the module in **Module Management**.

## Related pages

- [Make a Subclass](subclasses.md)
- [Make a Class Feature](class-features.md)
- [Character Options](character-options.md)
- [Rules Reference: Grants](../reference/rules-grants.md)
