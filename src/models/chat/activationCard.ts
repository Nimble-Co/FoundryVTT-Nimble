import { activation } from '../item/common.js';
import {
	appliedDamage,
	appliedHealing,
	attackResultChanges,
	costs,
	damageBack,
	defends,
	grantedActionOffers,
	incomingReactions,
	keptAmount,
	metadata,
	movementOffers,
	primaryDieBonuses,
	rerollHistory,
	targets,
} from './common.js';

const { fields } = foundry.data;

/** The fields of every card that an item use posts: the spell, feature and object cards. */
export const activationCardFields = () => ({
	...activation(),
	...appliedDamage(),
	...appliedHealing(),
	...grantedActionOffers(),
	...incomingReactions(),
	...rerollHistory(),
	...attackResultChanges(),
	...costs(),
	...defends(),
	...keptAmount(),
	...primaryDieBonuses(),
	...damageBack(),
	...movementOffers(),
	...metadata(),
	...targets(),
	isCritical: new fields.BooleanField({ required: true, initial: false, nullable: false }),
	isMiss: new fields.BooleanField({ required: true, initial: false, nullable: false }),
});

export type ActivationCardSchema = ReturnType<typeof activationCardFields>;
