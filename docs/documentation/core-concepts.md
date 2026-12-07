---
title: "Core Concepts"
---

# Core Concepts

Almost everything in the Nimble system comes down to two kinds of thing: **things that live in your world** (characters and creatures) and **things you drag onto them** (classes, spells, equipment, and so on). Once that clicks, every sheet and pack in the system makes sense.

## Things that live in your world

These appear in the **Actors** sidebar tab and can be placed on the map as tokens. There are four kinds:

| Kind | Use it for |
| --- | --- |
| **Character** | Player heroes. The full sheet, with the works: ancestry, background, class, leveling, inventory, spells, mana, and hit dice. |
| **NPC** | The GM's standard creatures, meaning most monsters and NPCs. A lean stat-block-style sheet built for running fights, not for leveling. |
| **Minion** | Weak creatures fielded in numbers. Like NPCs, but built for swarms: the system can group minions together in combat and roll their attacks as a group. |
| **Solo Monster** | Boss-type creatures designed to fight a whole party alone, such as the legendary monsters. |

Everything in the **Nimble Monsters** pack is an NPC or a minion; everything in **Nimble Legendary Monsters** is a solo monster.

![The Create Actor window showing the four actor kinds](/images/documentation/create-actor-type.png)

### Transformations

Any of these actors can turn into another creature and later turn back. The creature it turns into is its form. The sheet, items and effects stay the same. Only the look, the size and the numbers that you choose change.

You can transform an actor that you own. No GM needs to be online, and the creature can be one whose sheet you cannot open. Start in one of three ways:

- Drag a creature onto the actor's sheet.
- Right-click the actor's token, then click the paw.
- Open the menu of the sheet, then click **Transform**.

If the box in the window is empty, drag a creature into it. Choose a preset, then click **Transform**. Every preset changes the art, portrait and size:

| Preset | What else changes |
|---|---|
| Look only | Nothing. |
| Extra abilities | The actor gets the creature's abilities, and uses its saves and speeds when they are higher. |
| Keep HP and armor | As Extra abilities, and the actor's features, spells and items are Unusable. The window opens with this one. |
| Full creature | The actor uses the creature's HP, armor, saves, speeds, and resistances and immunities, and gets its abilities. Its features, spells and items are Unusable. The form ends at 0 HP. |

Under **Advanced**, you choose whose name, art and portrait, vision and light the actor has. The name can also be both, such as "Tessa (Owl)". When the settings differ from every preset, the preset reads **Custom**. A GM can click **Save as preset** to keep the settings for the world, and every user can then choose that preset.

The **Keep** boxes under **Advanced** choose which numbers stay the actor's own: HP, armor, saves, speeds, size, and resistances and immunities. The others come from the creature.

Under **Features, spells and items**, a group that you untick is **Unusable** while the actor is transformed. Under the creature's name, such as **From the Owl**, tick the abilities that the actor gets.

To turn back, click **End transformation**. It is free and it does not ask first:

- On the character sheet, it takes the place of **Level Up**. It is also on the Actions tab, under the name of the form.
- On the NPC sheet, it is above **Edit**. It is also the last card of the Actions.
- On the token and in the menu of the sheet, it takes the place of **Transform**. With an old sheet, use one of these.

A form also ends when you delete its effect on the sheet or the canvas panel, when you turn the effect off, and when its Lasts Until line or its time ends.

An actor has one form at a time, so end the form that it has before you start another. A level change, and a change of options or skill points at a rest, also waits until the form ends: it says "End the transformation first." and changes nothing. Field Rests and Safe Rests still work in a form.

An item, feature or spell can transform too. See [Transformation Effects](homebrew/transformation-effects.md).

::: details More about forms
- Under the presets, the window shows the HP, armor, Speeds, size and abilities that the actor gets, and how many of its items are Unusable.
- The effect of a form, such as "Owl form", has a copy of the creature's look. If you change or delete the creature, the form stays the same.
- A token that is not linked to its actor can transform alone. If you transform its actor from the Actors sidebar, all of that actor's unlinked tokens change, except a token that has its own form.
- The disposition and the bars of a token never change, and neither does when its name shows. In edit mode, you still change the actor's own name and portrait.
- If the creature's token has vision off, the actor keeps its own vision. Vision is off for the creatures in the system's compendiums. To use the vision of one, drag it to the Actors sidebar first, then use that copy.
- The combat tracker shows the art of the token. A name or an image that a GM gave to a combatant stays in Foundry's combat list.
- A form does not change the names and images on the cards that are already in chat. Transforming by hand posts nothing to chat, and it works the same with all Automation settings.
- An actor in a compendium cannot transform. The Party Inventory cannot transform, and no actor can turn into it.
:::

::: details Numbers in a form
- Ability scores, skills, mana, Wounds, class and level are always the actor's own.
- A saved preset with the name of another saved preset replaces it, after a question. The presets that come with the system cannot be replaced. A GM deletes a saved preset with its trash button. A form keeps its own copy of the settings, so a later change to its preset does not change it.
- Saves and speeds also have **Use higher**. It compares the actor's full number, with all its bonuses, and each Speed on its own, so a hero with Speed 7 that turns into an owl keeps Walk 7 and gets Fly 10. For each save, it takes the higher bonus and the better of advantage, normal and disadvantage.
- A number that you keep stays exactly as it was. Vulnerabilities go with resistances and immunities.
- When the actor uses the creature's save or Speed, its own bonuses to that number do not count.
- A hero that does not keep its armor gets the monster's armor: None, Medium or Heavy. It lowers damage as it does on a monster, and the sheet shows it. The hero can still Defend, from 0 plus the armor bonuses that are on.
- A monster that does not keep its armor gets the armor of the creature.
- A hero as the creature gives only its look, size and speeds, and the window says why.
- When the form ends, every number goes back. A bonus that the actor got during the form stays.
:::

::: details Unusable features, spells and items
- On each tab of the sheet, Unusable things are in a closed group at the bottom, **Unusable while transformed**. Open it to read, edit, equip, give, move or delete one. A given item is normal for its new owner.
- The groups are class features, spells, ancestry and background, boons, weapons, Unarmed Strike, armor and shields, and other items. A monster has a box for its own abilities. Click the number next to a group to tick single items.
- Class and subclass items always stay, and so do the abilities of the form. An item that the actor gets during the form follows its group.
- The rules and the always-on effects of an Unusable item are off. An Unusable Lithe, for example, gives no advantage on Initiative. Effects that were already on stay on, and so does Concentration.
- A kept number keeps the bonuses of Unusable items, so a kept Armor still counts a +3 armor. With the creature's armor, Unusable armor and shields add nothing. Ability scores, skills, Wounds and Hit Dice always keep their bonuses.
- Unusable armor, shields and weapons stay equipped, and count again when the form ends.
- An Unusable item keeps its charges and dice, and the maximum and die size that it gives a pool. Rests and other refills still restore them, but its refills for another pool are off.
- You cannot use an Unusable item, spell or Unarmed Strike from anywhere, such as the sheet, a macro, a chat card or the Defend window. A warning tells why, and nothing is spent. Weapon, cantrip and dice lists leave it out.
- A card or a window from before the form checks again when you click it, and works again after the form.

![The Features tab of a transformed Mage, with the Unusable while transformed group open](/images/documentation/unusable-group.png)
:::

::: details The creature's abilities
- **Features** and **Actions**, with the attack sequence, are copies of the creature's. Bloodied and Last Stand come only when ticked. Look only gives none.
- A hero sees them first on Actions and Features, under the form's name. An Action with no cost costs a hero the **Action cost for a hero**.
- On a hero, formulas use the hero's level. An attack with no attack type and no area is melee with Reach 1. Damage bonuses apply, and it counts for Rushed Attacks.
- An effect that an ability puts on the actor ends with the form. One on another creature stays.
- So does an effect that the item which gave the form puts on the actor later, such as from a button on its card.
- The copies go at the end. A given, moved or dropped copy is a normal item and stays. Nothing joins a stack of the form.
:::

::: details HP in a form
- When the actor does not keep its HP, the form has its own HP: the creature's maximum, or a custom number or formula such as `5 * @level`. The form starts with all of it, and the actor's own HP always comes back at the end.
- **End the transformation at 0 HP** is on at first. Damage that would bring the form to 0 HP ends it, so a hero does not start Dying or get a Wound. Setting HP to 0 on the sheet also ends it. A change on the token's HP bar does not.
- **Deal the extra damage** gives the actor only the damage above the form's HP, once. Resistances, armor and temp HP count only once. A hero with 30 of 40 HP is a Worg with 28 HP. 35 damage ends the form, and the hero has 23 HP. This damage can start Dying.
- With **End the transformation at 0 HP** off, the normal Dying rules apply in the form. When the actor keeps its HP, 0 HP is its own, and the normal rules apply too.
- Bloodied, Dying and Last Stand follow the HP at the start and at the end.
- Healing, a rest or a change by hand in a form with its own HP changes the form's HP, not the actor's.
- An unlinked token with its own HP gets the form's HP when its actor transforms, and its own HP back at the end.
:::

::: details What stays at the end
- **When the transformation ends** has a box for HP (only when the actor keeps its HP), temp HP, Wounds and dice pools, such as Fury Dice. A ticked value keeps what it is at the end. An unticked value goes back to what it was at the start. All are ticked at first.
- Only the dice pools that the actor had at the start go back. Charges always stay.
- What happened in play stays: conditions, other effects, items, spent mana, Hit Dice, charges, actions and gold.
:::

::: details When a form ends
- An effect that is off cannot hold a form, so the system deletes it when you turn it off.
- An end by Lasts Until or by time needs a GM online. Its Events line has no **Undo**. A player can end their own form in the other ways with no GM online.
- **Clear All** on the token removes conditions only, so the form stays.
- If the connection is lost during an end, what is left of the form does nothing. The system finishes the end before the actor transforms again, and when the world loads, by a GM for all actors and by a player for their own.
:::

::: details The size of a token in a form
- All tokens of the actor get the size of the creature's token, in every scene. The centre of each one stays as close to its place as the grid allows. Walls and other tokens do not stop the change.
- At the end, each token gets its own size back, around the place where it is then. A token that you made during the form gets the size of the prototype token. A copy gets the own size of the token that you copied.
- A width, height or depth that you change during the form stays at the end.
- A token's settings show its size in the form. The prototype token's settings and the actor's size window show the actor's own size. **Assign Token** gives the prototype token the token's own size, not the form's.
- A change of size is not movement. It adds no spaces moved, and a card still waits for its push or its move for free. When you undo a move, the token goes back to its place with the size that it has now.
:::

## Things you drag onto them

Everything else is an **item**, and in this system "item" means much more than physical gear. All of these are items you drag from a compendium (or the Items sidebar) onto a sheet:

- **Class** and **Subclass**
- **Ancestry** and **Background**
- **Boon**
- **Feature** (character abilities) and **Monster Feature** (creature abilities)
- **Spell**
- **Physical items**, the gear in your inventory

A class is not a menu you pick from. It's a thing you drag onto your character. Drop a class onto a character sheet and the sheet fills itself in: hit dice, saving throw tendencies, armor and weapon proficiencies, mana. As you level up, the class delivers its features to your sheet automatically, with the level-up window walking you through any choices. Ancestries, backgrounds, subclasses, and boons work the same way: drag them on, and what they provide arrives with them.

::: tip You usually won't drag these by hand
The character creator and level-up windows do the dragging for you. Knowing that it all works by drag-and-drop mostly matters when you homebrew or want to adjust a character manually.
:::

### The five kinds of physical item

Physical items (the system calls them "objects" in a few places) come in five flavors:

- **Weapon**: anything you attack with.
- **Armor**: what you wear.
- **Shield**: what you carry in your off hand.
- **Consumable**: potions, scrolls, and anything else that gets used up.
- **Miscellaneous**: everything else, such as rope, rations, trinkets, and loot.

The kind determines which fields the item sheet shows and how the item behaves in your inventory.

## Compendiums: the content library

The compendium packs are the system's read-only content library. Open a pack from the **Compendium Packs** sidebar tab to browse it, and drag anything out: onto a sheet, into the sidebar, or onto the map (for monsters).

::: warning Copy to your world before editing
Pack content is replaced whenever the system updates, so edits made inside a pack don't last. The habit to build: drag the thing into your world first (it becomes an independent copy), then edit the copy. Your world's copies are yours forever.
:::

## Items carry rules

Here's the idea that makes the whole system tick: an item can carry **rules**, small instructions that change the character carrying it. A cloak can raise your armor, a feature can add to your speed, a weapon can apply a condition when it hits, a class feature can set up a pool of dice for you to spend. When the item lands on a sheet, its rules take effect; remove the item and they're gone. Every class feature, boon, and magic item in the packs works this way, and you can write your own rules point-and-click with the [Rules Builder](rules-builder/index.md).

## Related pages

- [Creating a Character](characters/creation.md)
- [Monsters](gm/monsters.md)
- [What You Can (and Can't) Change](homebrew/index.md)
- [Rules Builder](rules-builder/index.md)
