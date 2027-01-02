export interface MinionAssignment {
	tokenId: string;
	targetId: string;
	sacrifice: boolean;
}

export interface AttackGroup {
	targetId: string;
	members: MinionAssignment[];
	formula: string;
}

/** Pool dice for the same target, keeping each attacker's miss and natural maximum independent. */
export function groupMinionAttacks(
	assignments: MinionAssignment[],
	formula: string,
): AttackGroup[] {
	const groups = new Map<string, MinionAssignment[]>();
	for (const entry of assignments) {
		const group = groups.get(entry.targetId) ?? [];
		group.push(entry);
		groups.set(entry.targetId, group);
	}
	return Array.from(groups, ([targetId, members]) => {
		const rolled = members.filter((member) => !member.sacrifice).length;
		const fixed = members.length - rolled;
		const die = /^(\d*)d(\d+)$/i.exec(formula);
		const dice = Number(die?.[1] || 1);
		const pool = die
			? `${rolled * dice}d${die[2]}`
			: rolled === 1
				? formula
				: `${rolled} × (${formula})`;
		const maximum = die ? String(fixed * dice * Number(die[2])) : `${fixed} × max(${formula})`;
		return {
			targetId,
			members,
			formula: [rolled ? pool : '', fixed ? maximum : ''].filter(Boolean).join(' + '),
		};
	});
}
