---
title: "The Character Sheet"
---

# The Character Sheet

The character sheet puts everything you touch during play (HP, Hit Dice, mana, rolls, items, spells) one click away. The rail on the left shows your hero at all times. The tabs on the right hold the rest. This page tours the sheet from left to right.

![The character sheet with the rail on the left and the Core tab open](/images/documentation/full-character-sheet.png)

## The rail

The rail is always visible, whatever tab is open:

- **Portrait, name and summary line.** The portrait frame always shows the whole image, and a blurred copy of the image fills the empty sides. To make the image fill the frame, raise its scale on the [Settings](#settings) tab. The summary line shows your level, ancestry, class, and subclass.
- **Inspiration seal.** The star seal in the top-right corner of the portrait. A crimson seal means that you have Inspiration, and a ghost ring means that you do not. Click the seal to grant Inspiration or to end it. Inspiration is an optional rule: the GM grants it, and you can spend it to reroll any single die. It ends after a Safe Rest.
- **HP** and **Temp HP.** Your current, maximum, and temporary hit points. Click a number to type a new one. The HP plate shows when you are Bloodied (half HP or less) or Dying (0 HP).
- **Wounds.** A meter with one segment per wound that your character can take. Click a segment to add or remove a wound.
- **Armor and speed.** Your armor value and your walking speed.
- **Roll Initiative.** Rolls initiative. If a combat is running, this also handles joining it. Once you roll in combat, the action tracker replaces this button. The roll posts an [Initiative card](../playing/dice-and-chat.md#the-initiative-card) that tells how many actions you start with.
- **Field Rest** and **Safe Rest.** Only out of combat. See [Rest & Recovery](../playing/rest-and-recovery.md).
- **Actions.** During combat, a box shows if it is your turn and your actions left. See [The action tracker](#the-action-tracker).
- **Meters.** Hit Dice, mana (only if your class uses mana), dice pools, and the resource pools of your features. See [Dice pools and charges](#dice-pools-and-charges).
- **Level Up** and **Edit.** At the bottom of the rail. See [Leveling Up](advancement.md) and [Edit mode](#edit-mode). While you are transformed, [End transformation](../transformations.md#end-a-transformation) takes the place of **Level Up**.

If the system finds a level choice that you did not make, a warning button shows above **Level Up**. Click it to correct the level.

### Edit mode

The sheet opens out of edit mode, so you cannot change your hero by accident. Click **Edit** at the bottom of the rail to turn on edit mode. The parts that you can configure get an outline: click an outline to open its window (Hit Points, Hit Dice, mana, size, ability scores, saves, skills, movement, damage defenses, and proficiencies). In edit mode you can also change the portrait and the name, revert your last level up, create features and spells, delete items, and type the uses of an item. Click **Edit** again to stop.

### The action tracker

When you are in a combat, the **Actions** box in the rail shows your actions as pips. Click a pip to spend or recover an action. When it is not your turn, a reaction spends 1 action, and you start your next turn with the actions that are left.

On your turn, **End Turn** fills the bottom of the box. If you have actions left, choose **End Turn** again to confirm or **Continue Turn** to keep playing.

### The narrow form

Make the window narrower than 560 px, and the rail becomes a header at the top with a strip of tabs under it. The portrait is a tile at the top left of the header, and the rest and Level Up icons sit next to **Roll Initiative**. Each tab keeps a short label under its icon. Under the tabs, a strip has a chip for each meter (Wounds, Hit Dice, mana and the pools): click a chip to open its meter. In the header, the pen turns on edit mode. Drag the edge of the window to make it wide again.

## Tabs

A click on a row uses the thing: it attacks with a weapon, casts a spell, or posts a feature to chat. The arrow at the start of a row shows its full text. The pen at the end of a row opens its window. The line under the name shows the facts first (the damage, reach and properties of a weapon, the range of a spell), then the first sentence of the text. Point to the uses, the mana cost, or the green action bars of a row to see what they mean.

### Core

Your numbers, and the place you roll from:

- **Abilities and saves**: click an ability score to roll an ability check, and click a save to roll it. Saves can carry a default advantage or disadvantage (from your class or ancestry). In edit mode, the outline on the saves opens a window where you can adjust each save's default roll mode and bonus, or reset them to what your class and items say they should be.
- **Skills**: click a skill to roll a skill check.
- **Speed**: each movement type that you have, for example Fly and Climb, and the bonus that changes it.
- **Proficiencies and defenses**: languages, armor, weapons, and your damage defenses.

All of these open a roll window first. See [Dice Rolls & Chat Cards](../playing/dice-and-chat.md) for what its options mean.

### Actions

Everything you can do on your turn, in groups: your equipped weapons, the features and spells that you use, the heroic actions (for example Move, Assess and Unarmed Strike), and your reactions (Defend, Interpose, Help and Opportunity Attack). The arrow text of each heroic action holds its rules text. The Move row shows each Speed you have, such as "Speed 7, Fly 10".

The **Show** menu at the top shows one group alone, for example only **Features**. **All** shows every group again. The menu goes back to **All** by itself when the group you picked is no longer there. It also goes back when a hotbar button shows the Actions tab, unless that button opens a choice step in the group you picked.

Some rows ask you to choose first. Then a choice step opens under the row: Assess shows its three options and then a skill list, and Opportunity Attack lists your equipped melee weapons and Unarmed Strike. The reactions show the name of your current target. This only tells you the target. It never stops you.

Only equipped weapons are offered as attacks, here and in the opportunity attack list. Unarmed strikes are always available, so you are never left with nothing to attack with. Attacking with a weapon you are not holding is refused, with a message saying so.

A weapon whose Strength requirement you do not meet still shows up and can still be used. Its row shows a warning icon and "Not enough Strength". Hover that warning for the Strength it asks for and the Strength you have.

Summoning spells and features appear on Actions outside combat unless their Summon rule says the creature disappears when combat ends. For example, **Summon Shadow** only appears here in combat. You can always find your spells on the Spells tab.

From level 2, the Shepherd sees **Lifebinding Spirit** on Actions both in and out of combat until they summon the spirit. Its attack or heal feature then takes the spell’s place. You can also click its ability under **Features → Companions → Active summons**. When the spirit is dismissed or the summon ends, the feature disappears and the spell returns.

A standard tier 1 cast costs 1 Mana and gives the spirit one heal. Both actions start at 1d6 + WIL. Each tier above the first steps the die up once, to d8 at tier 2, d10 at tier 3 and d12 at tier 4 or higher.

The green meter on Actions, Features and Companions gives one heal per Mana paid, including Mana spent on upcasting. A normal tier 3 cast grants three heals. A discount to 2 Mana gives two heals with the same d10. Heals keep increasing after the die reaches d12. The same meter stays below **Heal** in the roll window, even when you choose **Attack**. Posting a healing roll spends one heal. Attacking, cancelling or applying healing from the card does not spend another use. The last heal dismisses the spirit after the roll. A Safe Rest ends the summon, while a Field Rest keeps it. Recasting from Spells replaces the spirit with a fresh allowance. You can also choose **Dismiss** on Companions.

A feature that attacks or heals asks which in its cast window, and only the part you pick rolls.

You can drag an action from here to the macro hotbar for one-click access; see [Macros & the Hotbar](../gm/macros.md).

### Inventory

Your equipment and loot. Click a row to use it. Weapons, armor, and shields have an **EQUIP** tag. **Create Object** makes an item, or drag one in from a compendium. Coins and inventory slots sit at the top when your table tracks slots. Over the limit, the slots show a warning.

**My Inventory** and **Party Inventory** sit above the coins. The party list is shared gear and coins, with no slot limit. Create Object stays on My Inventory. Every object that is not a container shows a count, including a potion. Type the new count on the row.

The ellipsis or a right-click opens **Move to** and **Give to**. Move to is Party Inventory, then each container you carry. Give to is each other hero a player owns. The hand button moves coins the same way. A move you can save does not need a GM. A move onto a character you cannot edit needs a GM online, and does nothing if none is. A GM opens the world once before the list can be saved. It is named Party Inventory, hidden from the sidebar, and not a monster. The older sheet has a chest button beside Create Object that opens the same list.

::: details What a move does
A count above one asks how many. Moving an equipped object says it will be unequipped. Storing an equipped object asks first. Storing one that is not equipped does not. A container brings its contents. Drag onto a container to store an object, or onto the list to take one out. In edit mode, **Store in** or **Loose** does the same. A drop that would not fit is refused. A stored item has no **EQUIP** tag. Armor worn takes 1 slot, and stowed it takes 2. Deleting a container leaves its contents.
:::

### Features

Your class features, subclass features, ancestry, background, and boons, grouped by category. Click a feature to use it, or to post its details to chat. While you have an effect that a feature gave, such as Raging, its row shows **Active**. A click on the row still uses the feature, for example to Rage again.

Everything a class gives you sits under that class. The features it hands you automatically come first, then your subclass and the features it brings, then each named set of choices the class offers under a heading of its own, taken from the name of the set. A Shadowmancer sees **Lesser Invocations** and **Greater Invocations** as separate headings under their class rather than one long list, and a class offering no such choices shows no extra headings at all. Ancestry and background keep their own sections below. In each group, the features are in the order of the level at which you got them.

A feature that another feature of yours replaces stays in its group, greyed, with a note such as **Replaced by Rising Phoenix**. It has no use and gives no window or offer, and it is not on the Actions tab. You can still open its text and its window. When the feature that replaces it goes, it works again.

#### Companions

The Features tab has two lists: **Features** and **Companions**. The Companions list holds the creatures that fight alongside you.

**Available** shows a Beastmaster’s permanent companion. Choose one size at level 3. Small grants Keen Eyes, Medium grants Ferocious, and Large grants Alpha Protector. In **Level Up**, expand a size to read its abilities. Choose or type an animal and give it a name. Each level 2 Thrill of the Hunt pick starts on **Keep**. You can replace either or both with **Go for the Throat!** or **Protect Me!**, once each. A replaced ability leaves your sheet. Later Thrill of the Hunt choices include any companion abilities you still lack. The companion’s abilities also appear on **Actions**.

**Available to summon** lists what your features and spells can bring into play. A feature that allows one at a time, such as the spirit, leaves the list while its creature is out; one that allows several, such as shadow minions, says how many more you may call. **Summon** on a spell, or on Stompy, uses that feature: it posts the card, spends what the feature costs, and asks where a token goes. **Summon** on a friend who is not placed spends that friend's use and keeps them off the map for the time the feature states. A friend the feature says you may place gets **Place** after you summon them. Each entry shows the rules that feature states. A rule the feature leaves unsaid stays off the row. The time a summon lasts stays on this row, and the Effects tab keeps its own list for the hero's effects.

Not every companion stands on the map. Some ride your own token as a small badge at its corner, and some are not on the map at all — the rules abstract their position away, so there is nothing to place and nothing to collide with. Which of the three a creature is comes from the feature that brings it in, and you can tell at a glance: a companion that takes no square has no **Place** button. One of those is in play as soon as its card posts: the row on the card reads **Summoned**, with nothing to click.

To change the image of a companion that rides on your token, click its picture in **Available to summon** or **Active summons**. Choose an image in Foundry’s file browser or upload one if you have permission. The picture belongs to this hero and stays on the token badge each time you summon that companion.

**Pending summons** lists casts that still need a square. Choose **Place Token** here or **Place** on the original chat card. Right-click the map to cancel placement and come back later. Placing a token spends nothing extra. Confirming **Dismiss** ends the cast.

**Active summons** holds the creatures you have out on the scene you are looking at, one row per cast rather than one per creature, so three shadow minions from a single casting are one row reading **×3**. Click an ability beneath the summon to use it. Its arrow shows or hides the details, and the pencil opens the original feature for editing. Choose **Dismiss** in the header and confirm to end the entire cast. Cancelling leaves the summon in play.

**Select tokens** selects a cast’s creatures on the current map. **Select All** selects the entire group. In combat, choose **Shadow Minion Attack** here or on Actions. Choose your attackers, move them up to six spaces and assign each a target. You can target several tokens before opening the command to split the group evenly. Click **Attack** to post one card per target. For example, six minions in pairs roll **2d12** against each of three targets. A miss applies only to that minion. The command costs one action in total, once per turn.

**Shadow Magus** changes each regular minion’s attack from 1d12 at Reach 1 to **1d10 at Reach 5**. Check **Shadow Rush** next to any attacker to deal its maximum and kill it after attacking. **Swarming Shadows** grants a pending minion for each natural maximum rolled. Place it adjacent to that attack’s target. Shadow Rush skips the roll, so it cannot trigger Swarming Shadows.

For homebrew, add **Modify Summon Command** to the summoner’s feature and enter the Summon rule’s identifier. You can change the die and Reach, allow sacrifices, or choose an item to summon beside the target on a natural maximum.

A **Greater Shadow** has its own Reach 1 attack for 5d12. When it dies, five Shadow Minions appear under **Pending summons**. Place each within eight spaces of where it fell. Each tier above four adds one d12 to the attack and one minion on death. Dismissing a Greater Shadow ends the summon without triggering the split.

**Party companions** holds Adventuring Companions, which belong to the party rather than to one hero, so any hero can decide when one takes its action. **Pets and sidekicks** holds the creatures that are yours.

**Create** makes a new companion actor and links it. **Link** chooses an actor already in the world. Dragging an actor onto the list does the same. Each row opens the creature's sheet, puts its token on the scene you are looking at or takes it off again, and can unlink it. **Unlinking only removes the link** — the creature stays in the world, so you can link it again later, or to someone else.

Linking a companion also hands you control of it, so you can select its token, open its sheet and use its actions without asking the GM each time. An **Adventuring Companion** goes to every player, because any hero may decide when it acts; a sidekick or a pet goes to its own hero. Unlinking takes that control back.

::: details A companion whose actor was deleted
If the world actor behind a link is deleted, the row stays and says so, offering only **Unlink**. Hiding it would leave an entry nobody could see or clear.
:::

::: details Control the GM set by hand
The system only ever takes back the control it granted. If your GM gives someone access to a companion themselves, unlinking will not remove it. Both published rules also hand control back to the GM outside combat, which is a table convention rather than something the system enforces: a Foundry permission has no notion of "only during a fight".
:::

#### Nearby

Some creatures offer their abilities to whoever is standing close enough. When one is in range, what it offers appears in a **Nearby** group on your Actions tab, naming the creature it comes from and what taking it costs you. Walk out of range and it goes again.

The ability belongs to the creature offering it, so its numbers are that creature's, not yours. Taking one up is usually instead of an attack.

### Spells

Your known spells. The buttons at the top group them **By tier** or **By school**. Click a spell to cast it. Spells that can be upcast open a window asking how much mana to spend, with a preview of what the extra mana buys.

Dropping a spell from a compendium onto the sheet asks whether to add it to your spell list or to add it as a single-use spell scroll. If the spell's tier is above your highest unlocked spell tier, the spell list option shows a warning: the spell would be added to your list, but you would not be able to cast it.

Each spell row shows what casting it costs. For most classes that is the spell's tier in mana. Some classes pay from a pool of uses instead: their rows show the uses that are left and when they come back.

![The Spells tab with the spells grouped by school, and the mana meter in the rail](/images/documentation/character-sheet-spells-tab.png)

#### Casting without enough left to pay

A class that pays from a pool may also declare what happens when you cast anyway with the pool empty. The Shadowmancer is the example that ships with the system: Pilfered Power is a pool of uses equal to your Dexterity, spells always cast at your highest unlocked tier for one use, and casting on an empty pool asks you to confirm and then costs you half your maximum hit points. A cast that a feature makes free spends no use, for example a Pyroclasm from We'll ALL Burn!.

::: warning Greedy Pact is not automated
From Shadowmancer level 12 Greedy Pact replaces that fixed penalty with a saving throw that has three different outcomes, one of which changes the tier the spell is cast at. The system cannot express that yet, so from Shadowmancer level 12 it stops applying the penalty instead of applying the wrong one. Levels in other classes do not count toward this. The confirmation still offers the overdraw and says the cost is settled at the table. Roll Greedy Pact by hand and apply the result yourself.
:::

::: warning Hollow One is not automated
The Reaver subclass's Hollow One cuts you off from your patron, so you can no longer cast tiered spells using Pilfered Power; the sheet still shows the pool and still lets you cast. Handle this at the table: a Reaver does not cast tiered spells from the pool.
:::

### Effects

The conditions and effects on you. The tab count shows how many there are.

- **Conditions on you**: each condition that is on you now. The system sets Bloodied, Dying, Dead, Wounded, Last Stand and Concentration itself, so they show here while they are on.
- **The condition grid**: the conditions that you set by hand. A condition that is on is crimson, with a check. Click a condition to turn it on or off. Charged, Distracted, Marked and Smoldering are small buttons under **Other conditions**.
- **Active effects** and **passive effects**: the other effects on your character. While you have Inspiration, it is in **Active effects** too: click its row to end it when you spend it. An effect that an item gives shows the name of the item: change it through the item. To remove an effect of your own, click **Remove**, and the sheet asks first. Removing an effect that a use of an item gave, such as Raging, ends that state. The confirm has a line for each pool that the end empties, for example "Your Fury Dice are lost."

A group with nothing in it does not show. See [Conditions](../playing/conditions.md).

### Bio

Your character details: age, height, weight, gender, and notes. They read as text. Turn on edit mode to type them and to write the notes.

### Settings

Per-character sheet options: portrait positioning and scale, whether item macros run when you use an item, inventory slot tracking, your initiative bonus, and passive skill scores. The settings work at all times; you do not need edit mode. Each setting has one line that tells what it does. The buttons at the bottom export your character to PDF or to JSON (see [Importing & Exporting](../gm/import-export.md)).

This tab also shows your **Highest Unlocked Spell Tier**. The sheet works this out from the spell grants on your class, subclass, and features, so it normally needs no attention. If your table plays it differently, type the tier by hand. A tier you set stays until you click **Reset spell tier**, which hands the value back to the sheet.

## Dice pools and charges

Some features give you a resource that lives on the sheet rather than on a chat card.

**Charges** are a simple count, like 1 use per turn or 3 per safe rest. The row of the feature shows what you have left, and the count refills on whatever the feature says. Using a feature that costs a charge spends it for you, and if you have none left the use is blocked with a message explaining why. To correct the count by hand, turn on edit mode and type the uses on the row.

Some features spend an amount you choose instead of a fixed cost. An Oathsworn's Lay on Hands is the clearest example: the pool holds 5 x LVL points of healing power and refills on a safe rest, and using the feature asks how much of it to spend before healing your target for exactly that much. The roll window cannot be skipped for these, because the amount is yours to name. The chat card reports what you spent and what the pool is down to.

**Dice pools** hold rolled dice, and each die remembers the number it came up with. A Berserker's Fury Dice are the clearest example: you Rage, dice go into the pool, and they add to your attacks until the Rage ends. Each dice pool is a meter in the rail (in the strip under the tabs on a narrow sheet):

- **+** rolls one more die into the pool.
- **Click a die** to open its menu: **Set value** or **Discard**, when something at the table needs to be corrected by hand.
- **Discard all** empties the pool. The sheet asks first.

A feature that draws on a pool opens a choice step under its row: pick the dice you want, then click **Spend**. What that does depends on the feature: most **spend** the dice you picked and post the result (damage reduced, spaces you may move), while a few **change** a die instead, raising it to its highest value and leaving it in the pool. For those, dice already at their maximum are off, and you only get as many picks as the feature allows, so choosing another die swaps your selection. When the pool is empty, the step says so.

The choice step opens when you use the feature, and also when the system asks you to spend dice: the sheet opens on the tab of the feature, with the step open. If your sheet is closed, it opens for you.

Some features raise Judgment Dice by themselves, after the dice roll. Maximum Judgment raises the lowest die on each attack against you. Avenger raises one die per Wound on you or on an ally within your aura (Improved Aura makes it larger), then lets you move half your speed for free, also with no dice held. A hero or ally with no token on the scene has no effect. With Feature Effects off, you can use each of these items from the sheet and pick the die.

## Drag to the hotbar

Drag any row (weapon, spell, feature) or any heroic action onto Foundry's macro hotbar to create a macro that uses it directly. See [Macros & the Hotbar](../gm/macros.md).

## The old character sheet

The old character sheet is still in the system as a backup. To use it for one character:

1. Open the sheet of the character.
2. In the window, open the menu and click **Configure Sheet**.
3. In **This Sheet**, select **Character sheet (old)**, then click **Save**.

To go back, do the same steps and select **Character sheet**. A GM can change the sheet in **Default Sheet** in the same window, for the characters that have no sheet of their own in **This Sheet**. If your world saved the old sheet as its default before this update, characters keep opening in the old sheet until a GM selects **Character sheet** there. A character set to **Character sheet (old)** in **This Sheet** keeps it until it is changed there.

## Related pages

- [Creating a Character](creation.md)
- [Leveling Up](advancement.md)
- [Dice Rolls & Chat Cards](../playing/dice-and-chat.md)
- [Rest & Recovery](../playing/rest-and-recovery.md)
