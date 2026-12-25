**Example: an empowered version of a chosen feature.** A subclass feature that gives the empowered version of a Commander's order only while the hero has that order, as Arcane Command of the Spellblade does.

- **Label** → `Empowered: Face Me!`
- **Item** → drag the empowered feature from a compendium onto the slot
- **Predicate** → `feature:face-me`

When the hero gets *Face Me!*, from a level up, a rest swap or a drop, the empowered version comes too. When *Face Me!* goes, from a swap, a level down or a delete, the empowered version goes with it. Put the rule on the feature that stays on the hero, not on the item it gives: an item that is not on the hero cannot bring itself back.

::: details How the kept item stays in step
- The copy on the hero keeps a link to the rule. A copy of it that you drag to another hero is a plain item.
- A player can delete the kept item. It comes back only when the condition stops and then starts again, or when you change the rule's **Item**.
- When you change the rule's **Item**, the old copy goes and the new one comes.
- A kept item goes when the item that holds the rule goes, or when that item cannot be used, for example in a transformation.
:::
