import type { CostReceipt, GiveBackStep } from '#types/costReceipt.d.ts';
import type { CostPayer } from '#types/useCost.d.ts';
import { giveBackChosenCharges } from '../chargePool/spendChosenCharges.js';
import type { ChargeConsumptionDetail } from '../chargePool/types.js';
import { giveBack } from './costLedger.js';

/**
 * All that one item use spends before its card. When the card fails, `giveBack` gives it all
 * back, the last spend first, so a later spend from the same pool comes back before an earlier one.
 */
export class UseReceipt {
	readonly #actor: CostPayer;

	#steps: GiveBackStep[] = [];

	#charges: ChargeConsumptionDetail[] = [];

	constructor(actor: CostPayer) {
		this.#actor = actor;
	}

	/** The charges that the use spent: the card's charge record. */
	get charges(): ChargeConsumptionDetail[] {
		return [...this.#charges];
	}

	/** Record charges for the card that a step already on the receipt gives back. */
	recordCharges(spent: readonly ChargeConsumptionDetail[]): void {
		this.#charges.push(...spent);
	}

	/** Record a ledger receipt, or a step that gives back something else. */
	add(...parts: Array<CostReceipt | GiveBackStep | null | undefined>): void {
		for (const part of parts) {
			if (!part) continue;
			this.#steps.push(typeof part === 'function' ? part : () => giveBack(this.#actor, part));
		}
	}

	/** Record the charges that the roll window spent. */
	addCharges(spent: readonly ChargeConsumptionDetail[]): void {
		if (spent.length < 1) return;
		this.recordCharges(spent);
		this.add(() => giveBackChosenCharges(this.#actor as Actor | null, spent));
	}

	/** Give back all that the use spent. A step that fails is reported, and the others still run. */
	async giveBack(): Promise<void> {
		const steps = this.#steps.reverse();
		this.#steps = [];
		for (const step of steps) {
			await step().catch((error) =>
				console.error('Nimble | Could not give back the cost of a failed use.', error),
			);
		}
	}
}
