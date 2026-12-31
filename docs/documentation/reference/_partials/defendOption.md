The Defend Option rule is something the owner can do with a Defend. It shows in the Defend window that opens from the Reactions button on an attack card.

**Shows as** picks the kind:

- **With Defend**: a tick under "When you Defend". It works only with a row that Defends. **Only when you Interpose** shows the tick only on Interpose and Defend, not on a Defend alone.
- **Free Defend**: a row of its own that Defends with no action. It still uses the Defend for the round. **Use this item** casts the item (a spell spends its own mana and action); **More armor per upcast** adds armor for each step the player upcasts it. **Only when you Interpose** shows the row only as Interpose and Defend.

::: details Own Interpose range, and an item first
**Own Interpose range** gives a row with **Only when you Interpose** an Interpose of its own, up to that many spaces from the ally. The row's own cost covers it, and Interpose and Defend both count as used for the round. The normal Interpose (2 spaces) stays a row of its own. `0` uses the normal Interpose.

**Use an item first** uses one of the items before the Interpose and the Defend, free of its action and its use limits. Such a row works in this order:

1. The player picks the row and its ticks. The ticks of a Form that the item starts show already.
2. The item's own window opens, for example for the boons of the Form. A cancel spends nothing.
3. The row checks its cost, that Interpose and Defend are not used this round, Cannot use, and the range, with the size of the Form's token. When a check fails, nothing is spent.
4. The row's cost is spent once, and the item is used. A Form that the hero is in ends first, so its own Cannot use does not stop this row.
5. The hero Interposes, and then Defends with the ticks the hero has now, at the Armor after the item.
:::
- **Second Defend**: the owner can Defend one more time in a round, until their next turn begins.
- **When an Ally Defends**: a button on the card for the owner after an ally within **Range** Defends. A Neutral or Secret token is never an ally. **Range** is a formula, so `@auraReach` follows the owner's aura.

**Damage** sets what the Defend does to the damage: the attack misses or no damage (the owner takes none), or half the damage in place of the Armor (rounds up). **More armor** adds a formula to the Armor. With several options on one Defend, the order is fixed: a miss or no damage, then half or the Armor, then the rest.

**Use the reroll on this item or effect** rerolls the attack with the Reroll rule of the same item or effect, after the Defend. That Reroll rule then shows only in the Defend window, not under Change This Roll. Give that Reroll rule **Used by** → `Target`: with Interpose and Defend, the owner becomes the target and the reroll comes then. **Also when you Interpose** lets the tick go with an Interpose alone. Then only its cost, its reroll and its reminder work, as a message to the player; there is no Defend for the rest. **Condition on the attacker** puts a condition on the attacker. **Condition ends** → `At the start of the attacker's next turn` takes it off by itself. **Attack** is a formula for damage against the attacker when the hero uses the option, for example `1d4+@level`. Leave it empty for no attack. The player is asked first. Skipping the attack still lets the Defend happen. The damage rolls on a card that targets the attacker, the GM applies it from that card, and armor applies. **Reminder** is a line on the card for what the table still does by hand. The line starts with the name of the character who acts, as in "For Pip: Decoy: Move up to half your speed away." **Every attack this round** makes the Defend cover each later attack on the owner until their next turn, with nothing more to spend.

**Only when the attacker is** tests the creature that made the attack. It sees the attacker's `target:` tags and the marks the owner put on it, so `target:quarry` means "against my quarry".

The cost (charges, actions, mana, Wounds, and **Expend a dice pool**) is spent when the player confirms. **Expend a dice pool** expends every die of that pool and needs at least one die. **Once per turn** gives one use each turn, of any creature; all the Defend Options on the same item share it, and so does the use of the item when its Charge Consumer is **1/turn**. **Undo** on the target row gives it back.

**Example: Medium Protect Me!** When you Defend, your companion may first attack that creature for 1d4+LVL damage.

- A **Defend Option** rule: **Shows as** → `With Defend`, **Attack** → `1d4+@level`

**Example: Pocket Sand.** When you Defend against a melee attack, Blind the attacker and force them to reroll the attack.

- A **Reroll** rule for the reroll with disadvantage and its charges
- A **Defend Option** rule: **Shows as** → `With Defend`, **Attacks** → `Melee`, **Use the reroll on this item or effect** → on, **Condition on the attacker** → `Blinded`, **Condition ends** → `At the start of the attacker's next turn`

**Example: Exploit.** Reaction (whenever an ally within your aura Defends), you may expend your Judgment Dice to force an enemy within your aura to Interpose.

- A **Defend Option** rule: **Shows as** → `When an Ally Defends`, **Range** → `@auraReach`, **Expend a dice pool** → `judgment`, **Actions** → `1`, and a **Reminder** for the Interpose the table moves.

**Example: Windborne Protector.** (1/encounter) Reaction: when an enemy attacks, spend 2 mana to shift into a Fearsome Beast. Then you may Interpose from up to 12 spaces away and Defend for free.

- A **Charge Pool** rule of 1 that refills when an encounter starts and ends
- A **Defend Option** rule: **Shows as** → `Free Defend`, **Only when you Interpose** → on, **Own Interpose range** → `12`, **Use an item first** → Fearsome Beast, **Actions** → `1`, **Mana** → `2`, and that charge pool
