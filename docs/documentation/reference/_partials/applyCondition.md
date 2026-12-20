**Example: Skullringer Maul.** A heavy maul that dazes whoever it critically hits.

- **Label** → `Skullringer: daze on crit`
- **Condition** → `dazed`
- **Trigger** → `onCrit`
- **Effect** → an effect of the maul with Dazed on its **Details** tab, and its Lasts Until

When the GM applies the damage of a crit, the attack's target gains the condition. With a trigger about the owner, such as `onTurnStart` or `onRest`, the character that carries the item gains the condition instead. With no **Effect**, the condition stays until someone removes it.

**Source** limits an attack trigger to weapon or spell attacks. An attack with no item counts as a weapon attack. **Only attacks made through** limits it to attacks a feature causes, by the feature's identifier, such as `coordinated-strike`. It also takes attacks with the item of that identifier: Shadowfrost has `shadow-blast` with **Condition** `slowed`, so only its Shadow Blast hits Slow. Blank is every attack. Set **Attacks by** to **You and allies** and an attack that an ally makes through that feature also gives the condition, such as the attack Coordinated Strike! gives the ally.

::: details Attacks and Largest size
**Attacks** limits an attack trigger to melee or ranged attacks. A monster attack with no attack type is melee, and Any also takes an attack with no attack type, such as most spells. **Largest size** → **Your size** gives nothing to a target that is larger than the rule's creature is now, also during a Transformation. On the card, a larger target is left out of the rule's rows. Both start at Any, which changes nothing.
:::

**Example: Doom.** A monster whose attacks also Wound the target.

- **Trigger** → `onHit`, and a second rule with `onCrit`. A crit does not count as a hit for `onHit`.
- **Wounds** → `1`
- **Condition** and **Effect** → none

The attack card gets a Wound row. When the GM applies the damage, each target that takes it gains the Wound, and the row shows "On" and the name. A creature with no Wound track, such as a monster, gains no Wound, and the row says so. With the Feature Effects automation setting off, the row keeps its **Apply to Targets** button.

With the `onSaveFail` trigger, the rule gives its condition and its Wounds when the save fails. If a reroll then turns the save into a success, the rule takes back only the condition and the Wounds that the failed save gave.
