**Example: Pyromancer's Initiation.** A class feature that grants every tier 0 and tier 1 Fire spell.

- **Label** → `Pyromancer's Initiation`
- **Schools** → `fire`
- **Tiers** → `0`, `1`
- **Selection mode** → `auto`

To let the player pick instead, set **Selection mode** → `selectSpell` and **How many to choose** → `2`. To grant one specific spell, skip the filters and drag it onto **Specific spells**.

**Example: a wand of Ignite.** An object that lets any hero cast Ignite (tier 1) with no mana.

- **Specific spells** → Ignite
- **Selection mode** → `auto`
- **Mana** → None
- **Unlocked tier** → Ignore
- **Wand check** → on

A Berserker with no mana casts Ignite at tier 1, after a DC 11 Arcana check, because they are not proficient with wands. A Mage who has unlocked tier 3 casts it for free at tier 1, or upcasts it and pays only the mana above tier 1.

Its charges come from a **Charge Pool** with the printed charges and no recovery, and a [Charge Consumer](rules-resource.md#charge-consumer) spent on a cast of a spell it grants. To refill the wand, type the charges on its row. The compendium wand templates have these rules: drop the spell on the grant and set the charges.

::: details How the grant settings apply
- The settings apply only to Granted Spells, so they show only in the `auto` mode. On a class feature or a background, they show only when the rule names spells, because a school grant there gives plain spells.
- The cast reads the settings, so an edit of the rule changes the next cast of a Granted Spell that the hero has already.
- A spell that the hero knows on their own keeps the normal limits, also when the grant gives the same spell.
- **Always cast at tier** has priority over a class that casts at its highest tier. A tier above the hero's unlocked tier needs Unlocked tier **Ignore**, or the cast is refused. A tier below the spell's own tier casts at the spell's tier, and a spell that does not scale casts at its own tier.
- With Mana **None**, a rule that adds mana to a cast adds nothing. A rule that takes mana off makes an upcast cheaper. Other costs from rules, such as charges, still apply.
- **Wand check** is a DC 10 + spell tier Arcana check after the cast window, for a hero without the Wands weapon proficiency. On a failure the spell is not cast, but the cast's actions and its charge are spent. The try is no attack of the turn.
- **Cast actions** sets the actions each cast takes, in place of the spell's casting time. Empty keeps the spell's own. Use it for a wand that prints its own action count.
- A stowed wand keeps its Granted Spells and its charges.
:::
