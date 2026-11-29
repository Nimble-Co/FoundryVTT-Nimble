**Example: Unyielding Resolve.** A Wound that would land does not, and it still counts.

- **Change** → Stop them
- **Who decides** → Apply it

**Example: Unstoppable Force.** While Dying and Raging, two Wounds become one, and the three Wounds of a crit become two. One rule lowers both by 1.

- **Change** → Lower the number
- **Wounds** → `1`
- **Cause** → From damage while Dying
- **Critical** → Any
- **Who decides** → Apply it
- **Predicate** → `{ "$and": ["self:dying", "self:raging"] }`

**Example: Large Protect Me!** From level 7 this creature stops the Wound before it lands, and may then move 12 spaces. Before level 7 the creature may move for free after the Wound lands.

- **Change** → Stop them
- **Who** → This creature
- **Who decides** → Ask first
- **Move** → 12
- **Charge pool** → the encounter pool
