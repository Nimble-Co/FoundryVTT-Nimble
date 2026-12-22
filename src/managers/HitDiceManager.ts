import {
	type HitDiceOfSize,
	hitDiceOfCharacter,
	incrementDieSize,
} from '#utils/actor/hitDiceBySize.js';

class HitDiceManager {
	#actor: NimbleCharacterInterface;

	#max = 0;

	#value = 0;

	dieSizes = new Set<number>();

	constructor(actor: NimbleCharacterInterface) {
		this.#actor = actor;

		const bySize = this.bySize;
		for (const [size, { current, total }] of Object.entries(bySize)) {
			this.#max += total;
			this.#value += current;
			if (total > 0 || current > 0) {
				this.dieSizes.add(Number(size));
			}
		}
	}

	get max(): number {
		return this.#max;
	}

	get value(): number {
		return this.#value;
	}

	get smallest(): number {
		return this.dieSizes.size ? Math.min(...this.dieSizes) : 0;
	}

	get largest(): number {
		return this.dieSizes.size ? Math.max(...this.dieSizes) : 0;
	}

	get bySize(): Record<string, HitDiceOfSize> {
		return hitDiceOfCharacter(
			Object.values(this.#actor.classes ?? {}),
			this.#actor.system.attributes as Parameters<typeof hitDiceOfCharacter>[1],
		);
	}

	getHitDieData(size: number) {
		return this.#actor.system.attributes.hitDice[size] ?? undefined;
	}

	/** Rolls the dice of one size, each with STR. It does not spend the dice or heal. */
	async rollHitDice(
		dieSize: number,
		quantity: number,
		{ maximize = false, advantage = false }: { maximize?: boolean; advantage?: boolean } = {},
	): Promise<Roll | null> {
		if (quantity < 1) return null;

		const current = this.getHitDieData(dieSize)?.current ?? 0;
		if (current < quantity) return null;

		const strMod = this.#actor.system.abilities.strength.mod ?? 0;
		// Nimble's `khn` keeps the leftmost die on a tie, where Foundry's bare `kh` does not.
		const die = advantage && !maximize ? `2d${dieSize}khn1` : `1d${dieSize}`;
		const formula = Array.from({ length: quantity }, () => `(${die} + ${strMod})`).join(' + ');

		return new Roll(formula).roll({ maximize });
	}

	getUpdateData({ upperLimit = 0, restoreLargest = true }: UpdateDataOptions = {}) {
		if (!upperLimit) upperLimit = Math.max(Math.floor(this.max / 2), 1) || 1;

		const updates = {};
		let recovered = 0;
		const recoveredData: Record<string, number> = {};

		const data = Object.entries(this.bySize).sort(([a], [b]) => {
			if (restoreLargest) return Number.parseInt(b, 10) - Number.parseInt(a, 10);
			return Number.parseInt(a, 10) - Number.parseInt(b, 10);
		});

		data.forEach(([die, { current, total, temporary }]) => {
			current ??= 0;
			const consumed = total - (current - temporary);
			if (consumed === 0) return;
			if (recovered >= upperLimit) return;

			const recoverable = Math.min(consumed, upperLimit - recovered);
			recovered += recoverable;
			recoveredData[die] ??= 0;
			recoveredData[die] += recoverable;
			updates[`system.attributes.hitDice.${die}.current`] = current + recoverable;
		});

		// Perform rule clean up
		data.forEach(([die, { current, total }]) => {
			if (current === 0 && total === 0) {
				updates[`system.attributes.hitDice.${die}`] = new foundry.data.operators.ForcedDeletion();
			}
		});

		return { updates, recoveredData };
	}
}

export interface UpdateDataOptions {
	upperLimit?: number | undefined;
	restoreLargest?: boolean | undefined;
}

export { HitDiceManager, incrementDieSize };
