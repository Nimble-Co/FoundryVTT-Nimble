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

A Berserker with no mana casts Ignite at tier 1. A Mage who has unlocked tier 3 casts it for free at tier 1, or upcasts it and pays only the mana above tier 1.

::: details How the grant settings apply
- The settings apply only to Granted Spells, so they show only in the `auto` mode. On a class feature or a background, they show only when the rule names spells, because a school grant there gives plain spells.
- The cast reads the settings, so an edit of the rule changes the next cast of a Granted Spell that the hero has already.
- A spell that the hero knows on their own keeps the normal limits, also when the grant gives the same spell.
- **Always cast at tier** has priority over a class that casts at its highest tier. A tier above the hero's unlocked tier needs Unlocked tier **Ignore**, or the cast is refused. A tier below the spell's own tier casts at the spell's tier, and a spell that does not scale casts at its own tier.
- With Mana **None**, a rule that adds mana to a cast adds nothing. A rule that takes mana off makes an upcast cheaper. Other costs from rules, such as charges, still apply.
:::
