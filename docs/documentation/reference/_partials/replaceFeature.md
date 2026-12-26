**Example: an empowered version of a feature.** A feature that does the work of another feature of the hero, as each empowered order of the Spellblade replaces the order it empowers.

- **Replaced feature** → `face-me`

While the feature with this rule is on the hero, *Face Me!* stays on the Features tab, greyed, with the note **Replaced by** and the name of this feature. *Face Me!* has no use and gives no window or offer, and the Actions tab does not show it. When this feature goes, *Face Me!* works again. Together with a [Keep Item](#keep-item) rule on another feature, the empowered version comes and goes with the feature it replaces.

::: details What a replaced feature keeps
- The hero still has the feature, so a predicate such as `feature:face-me` stays true.
- Its pools stay, so no stored charge is lost while it is replaced. Its other rules do not run.
- The rule's Predicate is not read. A disabled rule replaces nothing, and so does a feature that the hero cannot use now, for example in a transformation.
:::
