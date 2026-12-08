/** A forced move of 2 spaces away from the user, for the targets, that ignores difficult terrain. */
export function forcedMoveNode(overrides: Record<string, unknown> = {}) {
	return {
		id: 'node1',
		type: 'move',
		kind: 'forced',
		recipient: 'targets',
		distance: '2',
		distanceBySize: {},
		ignoreDifficultTerrain: true,
		direction: 'away',
		parentContext: null,
		parentNode: null,
		...overrides,
	};
}

/** A damage step rolled as a flat `total`, that deals full damage on a hit. */
export function damagePacketNode(
	id: string,
	damageType: string,
	total: number,
	extra: Record<string, unknown> = {},
) {
	return {
		id,
		type: 'damage',
		damageType,
		formula: String(total),
		canCrit: false,
		canMiss: false,
		parentNode: null,
		parentContext: null,
		...extra,
		roll: {
			class: 'Roll',
			formula: String(total),
			total,
			evaluated: true,
			options: {},
			terms: [{ class: 'NumericTerm', number: total, evaluated: true, options: {} }],
		},
		on: {
			hit: [
				{
					id: `${id}-hit`,
					type: 'damageOutcome',
					outcome: 'fullDamage',
					parentNode: id,
					parentContext: 'hit',
				},
			],
		},
	};
}
