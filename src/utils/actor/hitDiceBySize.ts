const DIE_SIZES = [4, 6, 8, 10, 12, 20];

/** The die size that many steps up the d4 to d20 ladder. An unknown size stays as it is. */
function incrementDieSize(baseSize: number, steps: number): number {
	const currentIndex = DIE_SIZES.indexOf(baseSize);
	if (currentIndex === -1) return baseSize;
	return DIE_SIZES[Math.max(0, Math.min(currentIndex + steps, DIE_SIZES.length - 1))];
}

interface StoredHitDie {
	current?: number;
	temporary?: number;
	bonus?: number;
}

interface HitDiceSource {
	classes: readonly { hitDieSize: number; classLevel: number }[];
	hitDice: Readonly<Record<string, StoredHitDie | undefined>>;
	bonusHitDice: readonly { size: number; value: number }[];
	hitDiceSizeBonus: number;
}

interface HitDiceOfSize {
	current: number;
	total: number;
	/** The part of `current` that a Temporary Grant gave. */
	temporary: number;
}

/**
 * The Hit Dice of each die size: class levels, bonus dice and rule bonuses, after the
 * size bonus. Temporary dice can take `current` above `total`.
 */
function hitDiceBySize(source: HitDiceSource): Record<number, HitDiceOfSize> {
	const { hitDice, bonusHitDice, hitDiceSizeBonus } = source;
	const bySize: Record<number, HitDiceOfSize> = {};
	const entry = (size: number) => {
		bySize[size] ??= { current: 0, total: 0, temporary: 0 };
		return bySize[size];
	};
	const readStored = (size: number) => {
		const sized = entry(size);
		sized.current = Number(hitDice[size]?.current) || 0;
		sized.temporary = Number(hitDice[size]?.temporary) || 0;
	};

	const classSizes = source.classes.map((cls) => {
		const size = incrementDieSize(Number(cls.hitDieSize), hitDiceSizeBonus);
		entry(size).total += Number(cls.classLevel) || 0;
		readStored(size);
		return size;
	});
	const bonusSizes = bonusHitDice.map((bonus) => {
		const size = incrementDieSize(bonus.size, hitDiceSizeBonus);
		entry(size).total += bonus.value;
		if (!classSizes.includes(size)) readStored(size);
		return size;
	});
	for (const [key, data] of Object.entries(hitDice)) {
		const bonus = Number(data?.bonus) || 0;
		if (!bonus) continue;
		const size = incrementDieSize(Number(key), hitDiceSizeBonus);
		entry(size).total += bonus;
		if (!classSizes.includes(size) && !bonusSizes.includes(size)) readStored(size);
	}

	for (const data of Object.values(bySize)) {
		data.total = Math.max(data.total, 0);
		const temporary = Math.max(data.temporary, 0);
		data.current = Math.min(Math.max(data.current, 0), data.total + temporary);
		data.temporary = Math.min(temporary, data.current);
	}
	return bySize;
}

interface ClassItemLike {
	system?: { hitDieSize?: number; classLevel?: number };
}

/** The Hit Dice of each die size of a hero: its class items and its Hit Dice attributes. */
function hitDiceOfCharacter(
	classItems: Iterable<ClassItemLike>,
	attributes: {
		hitDice?: HitDiceSource['hitDice'];
		bonusHitDice?: HitDiceSource['bonusHitDice'];
		hitDiceSizeBonus?: number;
	},
): Record<number, HitDiceOfSize> {
	return hitDiceBySize({
		classes: [...classItems].map((cls) => ({
			hitDieSize: Number(cls.system?.hitDieSize) || 0,
			classLevel: Number(cls.system?.classLevel) || 0,
		})),
		hitDice: attributes.hitDice ?? {},
		bonusHitDice: attributes.bonusHitDice ?? [],
		hitDiceSizeBonus: attributes.hitDiceSizeBonus ?? 0,
	});
}

export type { HitDiceOfSize };
export { hitDiceBySize, hitDiceOfCharacter, incrementDieSize };
