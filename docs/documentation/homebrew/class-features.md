---
title: "Make a Class Feature"
---

# Make a Class Feature

This guide adds two things to the official Berserker at level 2. **Long Stride** is a feature that every Berserker gets. **Battle Habits** is a choice between two features.

You do not need a copy of the official class. New features go in your world, and the class finds them there.

## Add the feature

1. Open the **Compendium Packs** sidebar tab, then **Nimble Classes**, then **Berserker**.
2. On the **Progression** tab, click **+** on the level 2 row. A new feature opens.
3. Change its name to *Long Stride*. Click the image to pick a new one.
4. On the **Description** tab, write what players read: "Your speed increases by 1."

![The Berserker Progression tab with the level 2 row open. It shows Long Stride with a World tag, next to the official features](/images/documentation/homebrew-feature-progression.png)

The **World** tag marks a feature from your world. Click the feature's name to open it again, or the trash button to delete it.

## Make it do something

Players can read the description, but the system can't use it. A rule makes the feature change the character.

1. On the feature's **Rules** tab, click **Open Rules Builder**.
2. Click **Add Rule** and pick **Speed Bonus**.
3. Set **Bonus** to `1`.

![The Rules Builder with a Speed Bonus rule on Long Stride, with Bonus set to 1](/images/documentation/homebrew-feature-rule.png)

For other rules, read [Rules Builder](../rules-builder/index.md). Two more examples on this page show how to [let players use a feature](#let-players-use-it) and how to [limit its uses](#limit-its-uses).

## Let players choose one

1. On the Berserker's **Progression** tab, scroll down to **Feature Choices** and click **+**. A new feature opens.
2. Change its name to *Deep Breath*, and write its description.
3. On its **Config** tab, set **Group Identifier** to `battle-habits`. Players see this as the heading **Battle Habits**.
4. Set **Gained At Levels** to `2`. To give the choice at more levels, list them all, such as `2, 6`.
5. Back on the **Progression** tab, click **+** on **Battle Habits**. Name the new feature *Loud Mouth*. It already has the same group and levels.

![The Feature Choices section with the Battle Habits group open. It shows Deep Breath and Loud Mouth](/images/documentation/homebrew-feature-choice.png)

Players choose one feature each time. To let them choose two at level 2, set **Selection Count By Level** to `2: 2` on one feature in the group. The first number is the level, and the second is how many they choose.

## Check it in play

Make a level 1 Berserker and click **Level Up**. **Long Stride** is under **Class Features**. **Battle Habits** asks the player to choose one. Click the circle to choose a feature, or its name to read it. After the level up, the Berserker's speed is 1 higher.

![The level up window with Long Stride under Class Features and a choice between Deep Breath and Loud Mouth](/images/documentation/homebrew-feature-level-up.png)

## Let players use it

Players can click a feature with an activation to use it. This example adds **Grit Your Teeth**, which heals its user for 1d6.

1. On the Berserker's **Progression** tab, click **+** on the level 2 row. Name the new feature *Grit Your Teeth*, and write its description.
2. On its **Activation** tab, under **Core**, set the activation cost to **Action**.
3. Under **On use**, click **+** and pick **Healing**.
4. Set **Roll Formula** to `1d6` and **Who gets it?** to **The one who uses it**.

Players click the feature on their character sheet, then click **Roll**. For damage, saves and effects, read [Item Activations & Effects](activations.md).

### Limit its uses

This example gives **Grit Your Teeth** two uses, which come back on a Safe Rest. A Charge Pool holds the uses, and a Charge Consumer spends them. You need both.

1. On the feature's **Rules** tab, click **Open Rules Builder** and add a **Charge Pool** rule. Click its name at the top of the rule and type *Grit*.
2. Set **Max charges** to `2`.
3. Under **Recoveries**, click **Add entry**. Set **Trigger** to **Safe Rest** and **Mode** to **Refill to max**.
4. At the top of the rule, click the `</>` button. Change `"identifier": ""` to `"identifier": "grit"`, then click **Save JSON**.
5. Add a **Charge Consumer** rule. Set **Pool Identifier** to `grit`, and leave **Cost** at `1`.

The character sheet now shows **2/2 Safe Rest** next to the feature. Each use spends one. At 0, players can't use the feature until their next Safe Rest.

To share one pool between features, such as a resource for the whole class, set **Scope** to **actor** on the Charge Pool. Add a Charge Consumer to each feature that spends from it, with the same **Pool Identifier** and **Pool Scope** set to **actor**. For dice pools and more, read [Rules: Resources](../reference/rules-resource.md).

## What the Config tab does

The **+** buttons fill in these fields for you. If you make a feature in the **Items** sidebar, fill them in yourself.

| Field | What to enter |
| :--- | :--- |
| **Class Identifier** | The class's [Identifier](classes.md#names-and-identifiers), such as `berserker` |
| **Group Identifier** | For a feature that everyone gets, use a group that ends in `-progression`, such as `berserker-progression`, or leave it blank. Use any other name for a choice. |
| **Subclass Feature** | On only for a feature of a [subclass](subclasses.md) |
| **Gained At Levels** | Each level that gives the feature, such as `2` or `2, 6` |

![The Config tab of Long Stride, with its Class Identifier, Group Identifier and level](/images/documentation/homebrew-feature-config.png)

## If it does not show

- **The character already has that level.** The level up window only gives features for the new level. Drag the feature from the **Items** sidebar onto the character sheet. If the character missed a "choose one" feature, click **Missing level choices** on the sheet.
- **Class Identifier does not match.** It must be the same as the Identifier on the class's **Config** tab. This can happen after someone [renames the class](classes.md#names-and-identifiers).
- **Gained At Levels is empty.** The feature needs at least one level.
- **Subclass Feature is on.** Turn it off for a class feature.
- **Everyone gets a feature that should be a choice.** Its **Group Identifier** is blank or ends in `-progression`. Use another name.

## Related pages

- [Make a Subclass](subclasses.md)
- [Make a Class](classes.md)
- [Use it in another world](classes.md#use-it-in-another-world)
- [Rules Builder](../rules-builder/index.md)
