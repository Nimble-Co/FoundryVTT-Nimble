import type { ConditionCreature } from '#types/conditionRollMode.d.ts';
import type { FormulaActor, FormulaOwner } from '#types/formulaReferences.d.ts';
import type { pendingCardLines } from '#utils/chat/cardEvents.js';
import type { heldChangesForAttack } from '#utils/heldChange/heldChange.js';
import { heldChosenOf } from '#utils/heldChange/heldChoice.js';
import { DamageRoll } from '../../dice/DamageRoll.js';
import { type AttackActivation, deliveryOfAttack } from '../../utils/damage/attackDelivery.js';
import { attackHeldPlanOf } from '../../utils/heldChange/attackHeldPlan.js';
import { withConditionSources } from '../../utils/rolls/appliedConditionRollModes.js';
import { attackConditionLines } from '../../utils/rolls/attackConditionLines.js';
import { checkFormulaReferences } from '../../utils/rolls/formulaReferences.js';
import type { ResolvedMinionAttackActionContext } from './combatTypes.js';

/** Summoned attackers and combat tracker groups share one roll per creature. */
export async function rollMinionDamage(
	params: {
		targetActor: Parameters<typeof heldChangesForAttack>[0]['target'];
		soleTargetActor: ConditionCreature | null;
		usedUp: ReturnType<typeof pendingCardLines>;
		sacrifice?: boolean;
	},
	resolvedActionContext: Pick<ResolvedMinionAttackActionContext, 'actor' | 'selectedAction'>,
	formula: string,
) {
	const rollData =
		typeof resolvedActionContext.actor.getRollData === 'function'
			? resolvedActionContext.actor.getRollData(resolvedActionContext.selectedAction)
			: {};
	const conditions = attackConditionLines(
		resolvedActionContext.actor,
		resolvedActionContext.selectedAction.system?.activation,
		params.soleTargetActor,
		resolvedActionContext.selectedAction,
	).filter((line) => line.on);
	const held = attackHeldPlanOf({
		attacker: resolvedActionContext.actor as never,
		target: params.targetActor,
		area: false,
		attack: true,
		delivery: deliveryOfAttack(
			resolvedActionContext.selectedAction.system?.activation as AttackActivation | undefined,
			resolvedActionContext.actor,
			resolvedActionContext.selectedAction,
		),
		// Only the conditions give a minion group attack disadvantage.
		noDisadvantageToIgnore: !conditions.some((line) => line.step < 0),
		// No window opens, so with Feature Effects off no change is ticked.
		chosen: heldChosenOf(),
	});
	checkFormulaReferences(
		formula,
		resolvedActionContext.actor as FormulaActor,
		{ item: resolvedActionContext.selectedAction as FormulaOwner['item'] },
		{ rollData },
	);
	const rollOptions: DamageRoll.Options = {
		canCrit: false,
		canMiss: true,
		rollMode: 0,
		primaryDieValue: 0,
		primaryDieModifier: held.primaryDieBonus,
		...(conditions.length > 0
			? {
					rollModeSources: withConditionSources([0], conditions),
					conditionRollModes: conditions,
				}
			: {}),
	};
	held.applyToRoll(rollOptions);
	if (params.sacrifice) {
		rollOptions.maxDamage = 'hit';
		rollOptions.canMiss = false;
		rollOptions.canCrit = false;
	}
	const damageRoll = new DamageRoll(formula, rollData as DamageRoll.Data, rollOptions);
	await damageRoll.evaluate();
	await held.spend(params.usedUp);

	return { damageRoll, held };
}
