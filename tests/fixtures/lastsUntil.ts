import type { Moment } from '../../src/utils/lastsUntil/momentReached.js';

/** A turn moment with every field empty, and `fields` over it. */
export function moment(fields: Partial<Moment> = {}): Moment {
	return {
		kind: 'turn',
		boundary: null,
		clock: null,
		span: null,
		value: null,
		units: null,
		who: null,
		event: null,
		effectName: '',
		...fields,
	};
}

/** An actor in combat, made with the core `Actor` stand-in. */
export function combatActor(uuid: string, type = 'npc') {
	return new Actor({ uuid, type, inCombat: true } as never);
}

/** A combatant made from the core `Combatant` prototype, so `instanceof Combatant` holds. */
export function seatedCombatant(id: string, actor: object, type = 'npc') {
	return Object.assign(Object.create(Combatant.prototype), { id, actor, type, flags: {} });
}

/** A combat with this id whose `combatants.get` finds each of `combatants` by id. */
export function combatOf(id: string, combatants: Array<{ id: string }>): Combat {
	return {
		id,
		combatants: {
			contents: combatants,
			get: (combatantId: string) => combatants.find((each) => each.id === combatantId),
		},
	} as unknown as Combat;
}
