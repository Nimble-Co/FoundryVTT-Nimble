Nimble publishes no general summoning rule. Every feature that brings a creature into play states its own control, cost, timing and ending, and the published ones agree on almost nothing: shadow minions abandon their caster the moment combat ends, a Lifebinding Spirit lasts until it is recast or its healing runs out, and Stompy lasts one round. So this rule records what the feature itself says and nothing else. A box left empty is not a zero: the summon's entry shows it as **Ask the GM**, which is the honest answer when the book is silent.

**Example: Summon Shadow.** The Shadowmancer's cantrip.

- **Creature** → drag the *Shadow Minion* actor onto the slot
- **On the map** → `Its own token`
- **Controlled in combat by** → `The summoner`
- **Controlled out of combat by** → leave empty
- **Commanding costs** → `1`
- **Minion attacks** → `One command for the group`
- **Commands per turn** → `1`
- **How many at once** → `min(@intelligence, @level)`
- **At the cap** → `Refuse the summon`
- **Ends when** → a line for *combat ends*

Commanding a shadow minion costs an action and can be done once a turn, and the spell commands every minion at once rather than one of them. Out-of-combat control is left empty because the spell never says: the minions simply leave.

For your own group, put a **Summon** rule on the feature or spell, choose a token minion and set **Minion attacks** to **One command for the group**. Give the minion an action with a damage roll and reach. Its walking speed sets how far it can move. Each selected attacker can have one target, and attacks against the same target share a roll card. The command costs actions once, even across several targets. Choose **One minion at a time** for separate activations. Existing rules with this field blank group attacks when a command cost is set, including zero.

Use **Modify Summon Command** on a feature with the same summon identifier to change the damage die or reach, offer maximum damage at the cost of a minion’s life, or summon another creature beside a target on a natural maximum.

**Example: the Beastmaster's companion.** A companion with no token at all.

- **On the map** → `Not on the map`
- **Controlled in combat by** → `The summoner`
- **Commanding costs** → `1`
- **Ends when** → leave empty

The beast's hit points and movement are abstracted, so it never takes a square and never dies; the one action cost the subclass states is for commanding it to do something its own abilities do not cover. Leaving **Ends when** empty is correct here, because nothing ends it.

::: details Why control is two fields
Sidekicks and Adventuring Companions both change hands at the edge of combat: the player runs them in a fight and the GM runs them the rest of the time. One "controlled by" field cannot say that, so there is one for each side of the boundary. A feature that only speaks to one of them should leave the other empty.
:::
