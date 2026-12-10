Nimble publishes no general summoning rule. Every feature that brings a creature into play states its own control, cost, timing and ending, and the published ones agree on almost nothing: shadow minions abandon their caster the moment combat ends, a Lifebinding Spirit lasts until it is recast or its healing runs out, and Stompy lasts one round. So this rule records what the feature itself says and nothing else. A box left empty is not a zero: the summon's entry shows it as **Ask the GM**, which is the honest answer when the book is silent.

**Example: Summon Shadow.** The Shadowmancer's cantrip.

- **Creature** → drag the *Shadow Minion* actor onto the slot
- **On the map** → `Its own token`
- **Controlled in combat by** → `The summoner`
- **Controlled out of combat by** → leave empty
- **Commanding costs** → `1`
- **Commands per turn** → `1`
- **How many at once** → `min(@intelligence, @level)`
- **At the cap** → `Refuse the summon`
- **Ends when** → a line for *combat ends*

Commanding a shadow minion costs an action and can be done once a turn, and the spell commands every minion at once rather than one of them. Out-of-combat control is left empty because the spell never says: the minions simply leave.

**Example: the Beastmaster's companion.** A companion with no token at all.

- **On the map** → `Not on the map`
- **Controlled in combat by** → `The summoner`
- **Commanding costs** → `1`
- **Ends when** → leave empty

The beast's hit points and movement are abstracted, so it never takes a square and never dies; the one action cost the subclass states is for commanding it to do something its own abilities do not cover. Leaving **Ends when** empty is correct here, because nothing ends it.

::: details Why control is two fields
Sidekicks and Adventuring Companions both change hands at the edge of combat: the player runs them in a fight and the GM runs them the rest of the time. One "controlled by" field cannot say that, so there is one for each side of the boundary. A feature that only speaks to one of them should leave the other empty.
:::
