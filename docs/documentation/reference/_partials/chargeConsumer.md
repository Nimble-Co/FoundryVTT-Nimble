**Example: Wand of Scorching Rays.** Spend one of the wand's charges every time it is used.

- **Pool** → `wand-charges`
- **Pool scope** → `item`
- **Cost mode** → `fixed`
- **Cost** → `1`

The consumer goes on the item that spends the charges. It does not have to be the item that holds the pool: point **Pool** at any Charge Pool rule on the character. If too few charges are left, the item cannot be used. The chat card reports what the use cost.

**Example: Wand of Fly.** Set **Spent on** to a cast of a spell it grants. Each cast of the Fly that the wand's Grant Spells rule gives spends the charge, and a use of the wand itself spends nothing. At 0 charges the Fly cast is refused.

**Example: a pool you spend any amount of.** Set **Cost mode** to `variable` and the item asks the player how many charges to spend. **Cost** is the smallest amount they can pick, **Maximum cost** the largest. Leave **Maximum cost** blank to let them spend whatever the pool has.

The item's own damage and healing formulas read that amount as `@spent`, so a healing effect of `@spent` heals what was spent. Lay on Hands works this way: a pool of `5 * @level` that refills on a safe rest, and a variable consumer that heals what it spends.

An item with a variable consumer always opens its roll window, even when it is set to skip it.

**Example: Beastshift.** A fixed cost of `1` with **Use without a charge** on. The roll window of the item gets a tick, off at first. With the tick, the use spends no charge, for the uses Swiftshift and Friend of Beasts make free. An empty pool does not stop the item on the sheet, but a use without the tick still needs the charge. The system changes nothing else of a free use.

**Example: Burst of Speed.** A fixed cost of `1` with **1/turn** on. The item can be used 1 time each turn, of any creature. Its Defend options that are 1/turn share that use, so the item or one of its options can be used each turn, not each of them. Outside combat there is no limit.

**Example: Shadow Blast.** A 1/turn limit on an item that has no charges. Give the item a **Charge Pool** with **Hide from sheet** on, and a fixed cost of `0` with **1/turn** on. The item spends nothing, and the sheet and the chat card show no pool. The roll window of an item that is not a spell still lists the pool, with a cost of 0.

**Example: Heavy Strike.** Set **Spend from the attack card** to `hit` and **Button on attacks made with** to `weapon`. Using the item then spends nothing. Each weapon attack card of the hero that hits gets an **Add Damage** button that spends the **Cost** and adds **Damage** to the attack, such as `1d@pools.combat-dice.faces` for a roll of the Combat Die. **Push** pushes each target away by that many spaces, as a Move line on the card, and **Push by size** sets the push for one size, such as `@strength*2` for a Small target. A size that has no push of its own takes **Push**.

An item can have a fixed cost and a variable one on the same pool. The fixed cost comes out first and the player picks from what is left, so a pool of 10 with a fixed cost of 3 offers up to 7. If the pool cannot cover both, the item cannot be used.

A variable consumer will not work in these cases. The item cannot be used, and the message names the pool.

- **Two variable consumers on one pool.** The item asks once per pool, so the second has no answer of its own. Give it another pool, or make it a fixed cost.
- **Maximum cost below Cost.** Nothing is left to pick.
- **A hidden pool.** It has no control on the sheet, so there is nowhere to enter an amount.
- **A variable consumer on a spell.** Casting opens the upcast window, which asks for a tier. Put it on a feature or an item instead.
