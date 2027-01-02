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

### Give a summon limited actions

1. On the summoning item, open **Rules → Summon → Use pools**. Give each pool a unique identifier and set **Number of Uses** to a number or formula. Each cast starts with fresh pools.
2. Choose the meter label. **Per heal** is green, **Per attack** is red and **Per use** is neutral. Turn on **Dismiss when the last use is spent** only for pools that end the summon. Other pools disable their option when empty.
3. On the action item, add **Needs a Summon** with the same summon identifier. In **Activation**, enable **Choose one effect**. For each option, choose **No pool**, **Charge pool** or **Summon pool** and select or enter the pool identifier. Two options may share a pool. Posting the chosen option spends one use.
4. Under **Spell Scaling**, set changes per upcast step. **Number of Uses** adds to the named summon pool. **Increase Die Size** accepts a step count and a maximum die. **Flat Healing** adds a fixed amount to healing rolls. Enable **Apply the summoning spell’s upcast changes** on the action’s **Needs a Summon** rule to use those roll changes.
5. Under **Ends when**, choose the other events that dismiss the summon. Safe Rest and Field Rest are separate options. Rest covers either one.

For example, give an iron fox a bite pool with two attacks and a claw pool with one attack. Add two uses to bite per upcast step and set only claw to dismiss the fox when empty. Two tiers above base, the fox can bite six times. Spending its one claw use dismisses it even if it has bites left.

Lifebinding Spirit uses `@castManaSpent - @upcastSteps` as the starting allowance and adds one use to `heals` per step. The total equals the Mana actually paid. For a pool that simply equals the total Mana paid, use `@castManaSpent` alone and omit the per-step bonus.
