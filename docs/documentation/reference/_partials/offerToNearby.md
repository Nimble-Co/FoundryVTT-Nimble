Most rules act on the creature that holds them. This one acts on everybody else: it offers the item to the creatures standing near its holder, and they see it among their own actions for as long as they are close enough.

Nothing is copied onto anybody. Being in range is the whole qualification, worked out from where the tokens are each time a sheet is read, so a creature that walks into range gains the offer and one that walks out loses it with nothing left behind to tidy up. The item is still used from the creature making the offer, so its formulas read that creature rather than the one taking it up.

**Example: Stompy's Stomp.** The Songweaver's hill giant, whose signature move the whole battlefield can set off.

- **Label** → `Stompy's Stomp`
- **Within** → `6`
- **Offered to** → `Any creature`
- **Uses each** → `1`
- **Asks for a check** → `Influence`
- **Against DC** → `10`
- **Costs them** → `An attack`

With **Use when summoned** enabled, placing Stompy adjacent to the Songweaver opens the DC 10 Influence check as part of the three actions spent summoning him. Completing the check uses the Songweaver’s one Stomp. Closing the dialog leaves that use available. Stompy leaves at the start of the summoning Songweaver’s next turn or when combat ends.

Taking it opens the Influence roll dialog for whoever took it — the same one as clicking Influence on their sheet, with its advantage and situational controls — and reports the result against DC 10. The check belongs to the creature setting Stompy off, not to Stompy, who is a monster with no skills. A creature with no skill to roll is asked for the total the table judged.

The stomp's card then deals damage equal to the summoning hero's level plus that total. `@summonerLevel` and `@checkTotal` exist only for that use. The total is the one just rolled: rerolling the check afterwards leaves the damage card as it was posted. Choose who stood in the path on the card and apply the damage there. Where he walks stays with the table.

The book says "ANY creature within 6 spaces of Stompy can use this ability once instead of an attack", and **Any creature** means exactly that: an enemy standing next to Stompy can set him off too, which is usually the moment the table starts enjoying itself.

::: details "Once" counts per creature, per summoning
Each creature gets its own count, so six heroes around Stompy means six Stomps, not one. The count is tied to the summoned creature rather than to the feature, so summoning Stompy again at the next Safe Rest gives everybody a fresh use.
:::
