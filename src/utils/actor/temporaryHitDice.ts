/** The stored Hit Dice of one die size. `temporary` is the part of `current` that a Temporary Grant gave. */
interface HitDiceCount {
	current: number;
	temporary: number;
}

function normalized(stored: Partial<HitDiceCount>): HitDiceCount {
	const current = Math.max(0, Number(stored.current) || 0);
	const temporary = Math.min(Math.max(0, Number(stored.temporary) || 0), current);
	return { current, temporary };
}

/** The actor update that writes one die size. */
function hitDiceUpdate(size: number | string, count: HitDiceCount): Record<string, number> {
	return {
		[`system.attributes.hitDice.${size}.current`]: count.current,
		[`system.attributes.hitDice.${size}.temporary`]: count.temporary,
	};
}

/** A positive change gives temporary dice. A negative change takes back temporary dice only. */
function adjustTemporaryHitDice(stored: Partial<HitDiceCount>, change: number): HitDiceCount {
	const { current, temporary } = normalized(stored);
	const next = Math.max(0, temporary + Math.trunc(change));
	return { current: current + next - temporary, temporary: next };
}

/** A spend uses the temporary dice first. */
function spendHitDice(stored: Partial<HitDiceCount>, count: number): HitDiceCount {
	const { current, temporary } = normalized(stored);
	const spent = Math.min(current, Math.max(0, Math.trunc(count)));
	return { current: current - spent, temporary: Math.max(0, temporary - spent) };
}

/** A typed current. Down is a spend. Up adds permanent dice, up to the maximum plus the temporary dice. */
function setHitDiceCurrent(
	stored: Partial<HitDiceCount>,
	value: number,
	total: number,
): HitDiceCount {
	const before = normalized(stored);
	const target = Math.max(0, Math.trunc(value));
	if (target <= before.current) return spendHitDice(before, before.current - target);
	return {
		current: Math.max(before.current, Math.min(target, total + before.temporary)),
		temporary: before.temporary,
	};
}

/** The actor update that ends the temporary dice of every size. Null when no size holds any. */
function endTemporaryHitDiceUpdates(
	hitDice: Readonly<Record<string, Partial<HitDiceCount> | undefined>>,
): Record<string, number> | null {
	const updates: Record<string, number> = {};
	for (const [size, stored] of Object.entries(hitDice)) {
		if (!stored) continue;
		const { current, temporary } = normalized(stored);
		if (temporary < 1) continue;
		Object.assign(updates, hitDiceUpdate(size, { current: current - temporary, temporary: 0 }));
	}
	return Object.keys(updates).length > 0 ? updates : null;
}

/** The dice that are not temporary. */
function permanentHitDice(stored: Partial<HitDiceCount>): number {
	const { current, temporary } = normalized(stored);
	return current - temporary;
}

export {
	adjustTemporaryHitDice,
	endTemporaryHitDiceUpdates,
	hitDiceUpdate,
	permanentHitDice,
	setHitDiceCurrent,
	spendHitDice,
};
