import { HitDiceManager } from '#managers/HitDiceManager.js';
import { systemHookName } from '#system';
import type { OptionSwapSubmitData } from '#types/optionSwap.d.ts';
import { fieldRestBonusesOf } from '#utils/actor/fieldRestBonuses.js';
import { type HitDiceHealBonus, healWithHitDice } from '#utils/actor/healWithHitDice.js';
import { getManaRecoveryTypesFromClasses, restoresManaOnRest } from '#utils/actor/manaRecovery.js';
import { previewRecovery } from '#utils/chargePool/chargePoolPreview.js';
import { woundsHealedOnSafeRest } from '#utils/wounds/safeRestWounds.js';
import localize from '../utils/localize.js';

// Uses NimbleCharacterInterface ambient type from actor.d.ts

/** Extended NimbleCharacter interface for RestManager */
interface RestableCharacter extends NimbleCharacterInterface {
	HitDiceManager: HitDiceManager;
}

type ChargePoolRecoveryEntry = {
	label: string;
	previousValue: number;
	newValue: number;
	amount: number;
	icon?: string;
};

class RestManager {
	#actor: RestableCharacter;

	#data: RestManager.Data;

	#restType: 'field' | 'safe';

	#summary: string[];

	#recovery: {
		hitDiceRecovered: Record<string, number>;
		hpRestored: number;
		tempHpRemoved: number;
		manaRestored: number;
		woundsRecovered: number;
		chargePoolsRecovered: ChargePoolRecoveryEntry[];
		inspirationEnded: boolean;
	};

	#updates: { actor: Record<string, unknown>; items: Record<string, unknown>[] };

	// Fresh HitDiceManager instance created at rest time to ensure current data
	#hitDiceManager: HitDiceManager;

	constructor(actor: RestableCharacter, data: RestManager.Data) {
		this.#actor = actor;
		this.#summary = [];
		this.#restType = data.restType || 'field';

		// Create a fresh HitDiceManager to ensure we read current data
		this.#hitDiceManager = new HitDiceManager(actor);

		this.#updates = { actor: {}, items: [] };
		this.#recovery = {
			hitDiceRecovered: {},
			hpRestored: 0,
			tempHpRemoved: 0,
			manaRestored: 0,
			woundsRecovered: 0,
			chargePoolsRecovered: [],
			inspirationEnded: false,
		};

		const defaultData: RestManager.Data = {
			restType: 'field',
			makeCamp: false,
			skipChatCard: false,
		};

		this.#data = { ...defaultData, ...data };
	}

	get restTypes(): string[] {
		if (this.#restType === 'safe') {
			return ['fieldRest', 'recharge', 'round', 'turn', 'minute', 'hour', 'safeRest', 'day'];
		}

		return ['fieldRest', 'recharge', 'round', 'turn', 'minute', 'hour'];
	}

	async rest() {
		const {
			skipChatCard,
			makeCamp = false,
			activeAdvantageRuleIds = [],
			optionChanges = [],
		} = this.#data;

		if (this.#restType === 'safe') {
			this.#restoreHitDice();
			this.#restoreHitPoints();
			if (this.#shouldRestoreMana('safe')) {
				this.#restoreMana();
			}
			this.#restoreWounds();
			this.#restoreChargePools();
			this.#endInspiration();
		}
		if (this.#restType === 'field' && this.#shouldRestoreMana('field')) {
			this.#restoreMana();
		}

		// TODO: Call Pre Hook

		// Roll hit dice and collect results
		const { rolls, totalHealing, hitDiceSpent, bonuses, woundsHealed } =
			await this.#consumeHitDice();

		// Update Documents
		await this.#actor.update(this.#updates.actor);
		await this.#actor.updateEmbeddedDocuments('Item', this.#updates.items);

		// Broadcast rest completion for systems that react to rest events (e.g., charge recovery).
		(Hooks.callAll as (event: string, ...args: unknown[]) => boolean)(
			systemHookName('restCompleted'),
			this.#actor,
			{
				restType: this.#restType,
			},
		);

		// Broadcast stylized safe rest chat card
		if (this.#restType === 'safe' && !skipChatCard) {
			const hasRecovery =
				Object.keys(this.#recovery.hitDiceRecovered).length > 0 ||
				this.#recovery.hpRestored > 0 ||
				this.#recovery.manaRestored > 0 ||
				this.#recovery.woundsRecovered > 0 ||
				this.#recovery.chargePoolsRecovered.length > 0 ||
				this.#recovery.inspirationEnded ||
				// A fully rested character who only changed their options still has something
				// to report, and the table should see a build change.
				optionChanges.length > 0;

			// Only show chat card if something happened
			if (hasRecovery) {
				await ChatMessage.create({
					author: game.user?.id,
					speaker: {
						...ChatMessage.getSpeaker({ actor: this.#actor as object as Actor }),
						alias: this.#actor.name,
					},
					type: 'safeRest',
					system: {
						actorName: this.#actor.name,
						actorType: this.#actor.type,
						image: this.#actor.img,
						permissions: this.#actor.ownership?.[game.user?.id ?? ''] ?? 0,
						rollMode: 0,
						hitDiceRecovered: this.#recovery.hitDiceRecovered,
						hpRestored: this.#recovery.hpRestored,
						tempHpRemoved: this.#recovery.tempHpRemoved,
						manaRestored: this.#recovery.manaRestored,
						woundsRecovered: this.#recovery.woundsRecovered,
						chargePoolsRecovered: this.#recovery.chargePoolsRecovered,
						inspirationEnded: this.#recovery.inspirationEnded,
						optionChanges,
					},
				} as unknown as ChatMessage.CreateData);
			}
		}

		// Create stylized field rest chat card
		if (this.#restType === 'field' && !skipChatCard) {
			// Check modifiers
			const maximizeFromRules =
				(this.#actor.system.attributes as { maximizeHitDice?: boolean }).maximizeHitDice ?? false;
			const wasMaximized = makeCamp || maximizeFromRules;
			const hadAdvantage = activeAdvantageRuleIds.length > 0;

			// Get advantage source for display
			let advantageSource: string | null = null;
			if (hadAdvantage) {
				const advantageRules =
					(
						this.#actor.system.attributes as {
							hitDiceAdvantageRules?: Array<{ id: string; label: string; condition: string }>;
						}
					).hitDiceAdvantageRules ?? [];
				const activeRule = advantageRules.find((r) => activeAdvantageRuleIds.includes(r.id));
				if (activeRule) {
					advantageSource = `${activeRule.label} - ${activeRule.condition}`;
				}
			}

			await ChatMessage.create({
				author: game.user?.id,
				speaker: {
					...ChatMessage.getSpeaker({ actor: this.#actor as object as Actor }),
					alias: this.#actor.name,
				},
				sound: rolls.length > 0 ? CONFIG.sounds.dice : undefined,
				rolls: rolls.length > 0 ? rolls : undefined,
				type: 'fieldRest',
				system: {
					actorName: this.#actor.name,
					actorType: this.#actor.type,
					image: this.#actor.img,
					permissions: this.#actor.ownership?.[game.user?.id ?? ''] ?? 0,
					rollMode: 0,
					restType: makeCamp ? 'makeCamp' : 'catchBreath',
					hitDiceSpent,
					totalHealing,
					bonuses,
					woundsHealed,
					wasMaximized,
					hadAdvantage,
					advantageSource,
					manaRestored: this.#recovery.manaRestored,
					optionChanges,
				},
			} as unknown as ChatMessage.CreateData);
		}

		// TODO: Call Post hook
	}

	/** ------------------------------------------ */
	/** Consume Methods                            */
	/** ------------------------------------------ */
	async #consumeHitDice(): Promise<{
		rolls: Roll[];
		totalHealing: number;
		hitDiceSpent: Record<string, number>;
		bonuses: HitDiceHealBonus[];
		woundsHealed: number;
	}> {
		const { selectedHitDice, makeCamp = false, activeAdvantageRuleIds = [], bonusIds } = this.#data;

		// Check if the actor has the maximizeHitDice flag from rules (e.g., Oozeling's Odd Constitution)
		const maximizeFromRules =
			(this.#actor.system.attributes as { maximizeHitDice?: boolean }).maximizeHitDice ?? false;
		const shouldMaximize = makeCamp || maximizeFromRules;

		// Check if any active advantage rules apply to field-rest healing. Rules
		// scoped to other contexts (e.g., the Hardy boon's max-HP increase) are
		// excluded so they never grant advantage here.
		const advantageRules =
			(
				this.#actor.system.attributes as {
					hitDiceAdvantageRules?: Array<{ id: string; rollContext: string }>;
				}
			).hitDiceAdvantageRules ?? [];

		const hasAdvantage = advantageRules.some(
			(rule) =>
				(rule.rollContext ?? 'fieldRest') === 'fieldRest' &&
				activeAdvantageRuleIds.includes(rule.id),
		);

		const rolls: Roll[] = [];
		const hitDiceSpent: Record<string, number> = {};

		for (const [size, quantity] of Object.entries(selectedHitDice ?? {})) {
			const roll = await this.#actor.HitDiceManager.rollHitDice(Number(size), quantity, {
				maximize: shouldMaximize,
				advantage: hasAdvantage,
			});
			if (!roll) continue;
			rolls.push(roll);
			hitDiceSpent[size] = quantity;
		}

		const bonuses = fieldRestBonusesOf(this.#actor)
			.filter((bonus) => !bonusIds || bonusIds.includes(bonus.id))
			.map(({ label, source, amount }) => ({ label, source, amount }));
		const diceCount = Object.values(hitDiceSpent).reduce((sum, count) => sum + count, 0);
		const heal = await healWithHitDice(this.#actor, {
			spent: hitDiceSpent,
			rolls,
			applyToHP: true,
			bonuses,
			modifier: diceCount ? diceCount * (this.#actor.system.abilities.strength.mod ?? 0) : 0,
			maximized: shouldMaximize,
		});

		return {
			rolls,
			totalHealing: heal.rolled,
			hitDiceSpent,
			bonuses: heal.bonuses,
			woundsHealed: heal.woundsHealed,
		};
	}

	/** ------------------------------------------ */
	/** Recovery Methods                           */
	/** ------------------------------------------ */
	#restoreHitDice() {
		// Safe rest restores ALL hit dice
		// Use fresh HitDiceManager to ensure current data
		const maxHitDice = this.#hitDiceManager.max;
		const { updates, recoveredData } = this.#hitDiceManager.getUpdateData({
			upperLimit: maxHitDice,
			restoreLargest: true,
		});

		this.#updates.actor = foundry.utils.mergeObject(this.#updates.actor, updates);

		Object.entries(recoveredData ?? {}).forEach(([die, amount]) => {
			this.#summary.push(`Recovered ${amount} hit dice. (d${die})`);
			this.#recovery.hitDiceRecovered[die] = amount;
		});
	}

	#restoreHitPoints() {
		const { value, max, temp } = this.#actor.system.attributes.hp;

		this.#updates.actor['system.attributes.hp'] = { value: max, temp: 0 };

		if (max > value) {
			this.#recovery.hpRestored = max - value;
			this.#summary.push(`Restored ${max - value} hp.`);
		}

		if (temp > 0) {
			this.#recovery.tempHpRemoved = temp;
			this.#summary.push(`Removed ${temp} temporary hp.`);
		}
	}

	#restoreMana() {
		const { current, max } = this.#actor.system.resources.mana;
		if (current < max) {
			this.#updates.actor['system.resources.mana'] = { current: max };
			this.#recovery.manaRestored = max - current;
			this.#summary.push(`Restored ${max - current} mana.`);
		}
	}

	#shouldRestoreMana(restType: 'field' | 'safe'): boolean {
		const recoveryTypes = getManaRecoveryTypesFromClasses(Object.values(this.#actor.classes ?? {}));
		return restoresManaOnRest(recoveryTypes, restType);
	}

	#restoreWounds() {
		const { value } = this.#actor.system.attributes.wounds;
		const healed = woundsHealedOnSafeRest(this.#actor, value);
		if (healed <= 0) return;

		this.#updates.actor['system.attributes.wounds'] = {
			value: Math.max(value - healed, 0),
		};
		this.#recovery.woundsRecovered = healed;
		this.#summary.push(
			healed === 1
				? localize('NIMBLE.safeRest.woundRecovered')
				: localize('NIMBLE.safeRest.woundsRecovered', { count: String(healed) }),
		);
	}

	#endInspiration() {
		if (!this.#actor.system.resources.inspiration) return;
		this.#updates.actor['system.resources.inspiration'] = false;
		this.#recovery.inspirationEnded = true;
		this.#summary.push('Inspiration ended.');
	}

	#restoreChargePools() {
		const recoveryPreview = previewRecovery(this.#actor as unknown as Actor, 'safeRest');
		for (const pool of recoveryPreview) {
			if (pool.recoveredAmount > 0) {
				this.#recovery.chargePoolsRecovered.push({
					label: pool.label,
					previousValue: pool.previousValue,
					newValue: pool.newValue,
					amount: pool.recoveredAmount,
					icon: pool.icon,
				});
				this.#summary.push(`Recovered ${pool.recoveredAmount} ${pool.label}.`);
			}
		}
	}
}

/** One pool or skill the character changed, named for display on the rest card. */
interface OptionChange {
	label: string;
	removed: string[];
	added: string[];
}

declare namespace RestManager {
	interface Data {
		restType: 'field' | 'safe';
		makeCamp?: boolean;
		skipChatCard: boolean;
		selectedHitDice?: Record<number, number>;
		activeAdvantageRuleIds?: string[];
		/** The Field Rest bonuses that the window showed ticked. Absent (no window): every bonus. */
		bonusIds?: string[];
		/** What the rest dialog's option swap section submitted, if it was shown. */
		optionSwap?: OptionSwapSubmitData;
		/** Class options and skills the character changed as part of this rest. */
		optionChanges?: OptionChange[];
	}
}

export { RestManager };
export type { OptionChange };
