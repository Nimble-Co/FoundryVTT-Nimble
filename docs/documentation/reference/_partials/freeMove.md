**Example: Swift Fury.** Whenever the Berserker gains one or more Fury Dice, they can move up to DEX spaces for free, ignoring difficult terrain.

- **Label** → `Swift Fury`
- **Trigger** → `onPoolGain`
- **Dice pool** → `fury`
- **Distance** → `@dexterity`
- **Recipient** → `self`
- **Ignores difficult terrain** → on

When the trigger fires, the rule posts a small card that says why, for example "gained Fury Dice". The card title is the rule's **Label**, or the item name when the label is empty. The creature's next drag then counts as the Free Move, so it does not draw on the creature's speed for the turn. Nothing moves by itself, and the player can choose not to move. See [Forced Movement and Moves for Free](../gm/combat.md#forced-movement-and-moves-for-free) for how the card follows the move and what its tag shows.

The rule posts nothing while the **Pushes, Pulls and Moves for Free** toggle is off, or while **Movement Count** is off, because Pushes, Pulls and Moves for Free needs it. The **Feature Effects** toggle does not stop it. It also posts nothing when the distance comes to zero for every creature, for example Swift Fury with DEX 0 or less.

**Recipient** `allies` or `selfAndAllies` gives one move to each ally within **Allies within (spaces)** of this creature, and each player moves their own token. Advance! works this way: when a Champion of the Vanguard uses Coordinated Strike, the Commander and each ally within 12 spaces can first move up to half their speed. In **Distance**, `@speed` is the speed of the creature that moves, so each creature's distance uses its own speed.

**Whisper the card** is not set by default, so everyone sees the card. Set it to show the card only to the feature's owner, the players whose creatures get the move, and the GM. The ruler still shows the Free Move to everyone who sees the drag.

**Charge pool** limits how often the rule posts its card. With a 1/round pool, the rule posts once a round and spends the charge when its card posts. Leave it empty for no limit.

**Trigger** `onChargePoolGain` lets the creature move when **Gained charge pool** gains one or more charges. It does not fire when a dice pool gains dice, and **Trigger** `onPoolGain` does not fire when a charge pool gains charges. I Have the High Ground uses it for Thrill of the Hunt, and a second Move for Free rule with `onInitiativeRolled`. Both use **Distance** `floor(@speed / 2)` and **Ignores difficult terrain**. The player still chooses where to stop, or chooses not to move.

::: details Kind Teleport
**Kind** `Teleport` gives a teleport in place of a move for free, with the range in **Distance**. **Only to places the creature can see** then makes the outline leave out the spaces behind walls that block sight. A teleport crosses difficult terrain, so the rule hides **Ignores difficult terrain** for it. See [Teleports](../gm/combat.md#teleports).
:::

**Trigger** `onCritThrough` puts the move on the card of an attack made through this item, when that attack is a crit. How'd YOU get here?! uses it: its card gives the Cheat an attack line, and a crit with that attack lets them "teleport" up to 4 spaces again.

**Trigger** `onRangedWeaponAttack` puts the move on the card of each ranged attack this creature makes with a weapon: a weapon attack, or an ability that attacks with a ranged weapon. Melee attacks and spells do not count. Unparalleled Survivalist uses it with **Distance** `floor(@speed / 2)`, so the Hunter can move up to half their speed before they apply the damage.
