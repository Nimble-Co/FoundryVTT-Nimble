---
title: "Make a Subclass"
---

# Make a Subclass

This guide adds a subclass to the official Berserker, called **Path of the Quiet Storm**. It has one feature at level 3.

You do not need a copy of the official class. The new subclass goes in your world, and the class finds it there.

## Add the subclass

1. Open the **Compendium Packs** sidebar tab, then **Nimble Classes**, then **Berserker**.
2. On the **Progression** tab, scroll down to **Available Subclasses** and click **+**. A new subclass opens.
3. Change its name to *Path of the Quiet Storm*. **Do this before you add features**, because they link to the subclass by name.
4. On the **Description** tab, write what players read when they choose it.

On the **Config** tab, **Parent Class** is already `berserker`. This tells the system which class the subclass belongs to.

![The Config tab of Path of the Quiet Storm, with its Identifier and Parent Class](/images/documentation/homebrew-subclass-config.png)

## Add its features

1. On the Berserker's **Progression** tab, click **Path of the Quiet Storm** to open it.
2. Click **+** on **Level 3**. Change the new feature's name to *Hush Before Thunder*, and write its description.
3. Do the same at levels 7, 11 and 15.

![Available Subclasses with Path of the Quiet Storm open. It shows Hush Before Thunder at level 3](/images/documentation/homebrew-subclass-list.png)

Subclass features can use rules and activations, like class features. See [Make it do something](class-features.md#make-it-do-something).

## Check it in play

Level up a Berserker from 2 to 3. Under **Subclass**, click the circle on **Path of the Quiet Storm**. **Hush Before Thunder** then shows under **Class Features**.

![The level up window with Path of the Quiet Storm chosen, and Hush Before Thunder under Class Features](/images/documentation/homebrew-subclass-level-up.png)

Players choose a subclass when they level up to 3. After that, each level up gives them the subclass features for the new level.

## Rename a subclass

Features find their subclass by its name, in lowercase with dashes. A typed Identifier does not change this. After a rename, the features still use the old name, so they no longer show under the subclass. Each character with the subclass also keeps a copy with the old name. To link everything again:

1. Write the new name in lowercase, with dashes for spaces and no symbols. For example, *Path of the Mountainheart* becomes `path-of-the-mountainheart`.
2. Open each of its features in the **Items** sidebar.
3. On the feature's **Config** tab, paste this value into **Group Identifier**.
4. On each character with the subclass, open the **Features** tab. Click the edit button next to the subclass, and give it the same new name. If you skip this step, that character gets no more features from the subclass.

## If it does not show

- **The subclass is not in the level up window.** **Parent Class** must be the same as the Identifier on the class's **Config** tab, such as `berserker`. This can happen after someone [renames the class](classes.md#names-and-identifiers). Players can only choose a subclass when they level up to 3.
- **The subclass has no features.** On each feature, check these fields on the **Config** tab:
  - **Class Identifier** is the class's Identifier.
  - **Group Identifier** is the subclass's name in lowercase with dashes. If someone renamed the subclass, [link its features and characters again](#rename-a-subclass).
  - **Subclass Feature** is on.
  - **Gained At Levels** has the right level.
- **The character already has that level.** Drag the feature from the **Items** sidebar onto the character sheet.

## Related pages

- [Make a Class](classes.md)
- [Make a Class Feature](class-features.md)
- [Use it in another world](classes.md#use-it-in-another-world)
- [Leveling Up](../characters/advancement.md)
