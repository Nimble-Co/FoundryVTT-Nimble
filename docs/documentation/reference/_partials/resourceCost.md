**Example: Storm Wake.** Each use spends 3 mana.

- **Resource** → `Mana`
- **Spend mode** → `Fixed`
- **Amount** → `3`

Put the rule on the item whose use has the cost. An item can have more than one cost. The system checks every cost before the roll. When the creature does not have enough, the use stops with a message, and nothing is rolled or spent.

What each resource needs:

- **Mana** and **Temp HP**: at least the amount.
- **HP**: more than the amount, so the creature keeps 1 HP.
- **Wounds**: room for every Wound below the maximum.
- **Hit Dice**: at least the **Least Hit Dice**, of any size.

**Using Beyond What You Have** sets what happens when a use needs more than the creature has:

- **Not Allowed** (the default): the use stops.
- **Allowed**: the player confirms first. Then the creature spends or sacrifices what it has.
- **Half Max HP Damage**: as Allowed, and the creature also takes damage equal to half its max HP.

The **Amount** can be a number, a formula such as `@level`, or a roll such as `1d4`. A roll is rolled at each use.

**Example: Supercharge.** Spend 0 mana or more, up to your WIL.

- **Resource** → `Mana`
- **Spend mode** → `Variable`
- **Minimum** → `0`
- **Maximum** → `@will`

The roll window asks for the amount. The amount starts at the minimum and stops at the maximum or at what the creature has, whichever is lower.

**Example: Infuse Strength.** Spend any number of Hit Dice, and heal the target as in a Field Rest.

- **Resource** → `Hit Dice`
- **Least Hit Dice** → `1`
- **Most Hit Dice** → empty (all the Hit Dice the hero has)
- **Field Rest maximum** → on
- A healing step: `@cost.hitDiceRoll + @cost.hitDice * @strength`

The roll window has a **Hit Dice** row for each die size the hero has, such as **d8 Hit Dice 2 / 6**. Each row stops at what the hero has of that size, temporary dice in it. Temporary Hit Dice go first. The use rolls the spent dice once, and the card shows the roll, such as **Cost: 2 Hit Dice (Infuse Strength). Roll 2d8: 11**. With **Field Rest maximum** on, a rule that gives Hit Dice their maximum at a Field Rest, such as Odd Constitution, gives them their maximum here too.

The card shows what the use took, such as **Cost: 3 Wounds (Enveloped by the Master)**. The damage and healing formulas of the item read it as `@cost.mana`, `@cost.hp`, `@cost.tempHp`, `@cost.wounds` and `@cost.hitDice`. `@cost.hitDiceRoll` is the sum the spent Hit Dice rolled. For example, `(@cost.mana)d8` rolls 1d8 for each mana spent.

::: details Edge cases
- A Temp HP cost spends only temp HP, never HP.
- A sacrifice of HP is not damage: armor, damage triggers and Concentration checks do not apply.
- With Allowed, mana, temp HP and HP go down to 0, never below. Every Wound applies, also past the maximum, and the usual death rules follow. On **Cancel**, the use stops and nothing is spent.
- Half Max HP Damage has the same consequences as Casting Beyond the Pool on a class.
- The check uses the lowest result of a rolled amount. With Not Allowed, a roll higher than the creature can cover stops the use, and nothing is spent. With a different choice, the player is asked after the roll.
- A variable amount stops at what the creature has. Only a minimum above it asks to use beyond what the creature has.
- A variable HP amount stops at current HP minus 1. When the creature cannot cover the minimum, the use stops before the roll window opens.
- The consequence applies after the item's own cost, such as the mana of a spell. When that cost stops the use, there is no consequence.
- The roll window says what the use costs, such as "When you roll, it spends 2 Mana and you sacrifice 5 HP." A healing step that reads `@cost` adds what it heals with the amounts picked, such as "Your target heals 2d8 + 4." A damage step whose only dice are the ones the cost rolled, such as `@cost.hitDiceRoll`, adds the damage, and the conditions that the steps give the targets, such as "Each target takes 3d10 Fire damage and is Smoldering." Other damage, such as `(@cost.hitDice)d8` or damage under a save, shows in the damage line under the fields.
- A Hit Dice cost has no **Using Beyond What You Have**: a hero with fewer Hit Dice than the least count cannot use the item. Advantage on Hit Dice at a Field Rest does not apply to the roll.
- The **Use** button is off while the picks are below the least count. The rows do not hold the least count, so the player can move a die to a different size. When the player clicks **Use**, the system checks the Hit Dice again: a hero who has fewer than the least count now gets the notice, and nothing is spent.
- When a use stops after the spend, each die size and its temporary dice come back.
- `@spent` stays the charges of a Charge Consumer.
- With the **Costs** automation setting off, nothing is checked or spent. A variable cost still asks for the amount, a roll is still rolled, the formulas still read the amount, and the card still shows the cost lines.
:::
