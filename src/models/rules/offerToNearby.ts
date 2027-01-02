import type { SkillKeyType } from '#types/skillKey.js';
import type { OfferReplaces, OfferWhoMayUse } from '#utils/companions/nearbyOffers.js';
import { OFFER_REPLACES, OFFER_WHO_MAY_USE } from '#utils/companions/nearbyOffers.js';
import { withWidget } from './_widgetOption.js';
import { NimbleBaseRule } from './base.js';

function schema() {
	const { fields } = foundry.data;

	return {
		range: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				blank: false,
				initial: '6',
				label: 'NIMBLE.rules.offerToNearby.range.label',
				hint: 'NIMBLE.rules.offerToNearby.range.hint',
				widget: 'formula',
			}),
		),
		whoMayUse: new fields.StringField({
			required: true,
			nullable: false,
			blank: false,
			initial: 'any' satisfies OfferWhoMayUse,
			choices: () =>
				Object.fromEntries(
					OFFER_WHO_MAY_USE.map((key) => [key, `NIMBLE.rules.offerToNearby.whoMayUse.${key}`]),
				),
			label: 'NIMBLE.rules.offerToNearby.whoMayUse.label',
			hint: 'NIMBLE.rules.offerToNearby.whoMayUse.hint',
		}),
		checkSkill: new fields.StringField({
			required: true,
			nullable: true,
			initial: null,
			choices: () => CONFIG.NIMBLE.skills as Record<string, string>,
			label: 'NIMBLE.rules.offerToNearby.checkSkill.label',
			hint: 'NIMBLE.rules.offerToNearby.checkSkill.hint',
		}),
		checkDc: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				blank: true,
				initial: '',
				label: 'NIMBLE.rules.offerToNearby.checkDc.label',
				hint: 'NIMBLE.rules.offerToNearby.checkDc.hint',
				widget: 'formula',
			}),
		),
		sheetText: new fields.StringField({
			required: true,
			nullable: false,
			blank: true,
			initial: '',
			label: 'NIMBLE.rules.offerToNearby.sheetText',
			hint: 'NIMBLE.rules.offerToNearby.sheetTextHint',
		}),
		successText: new fields.StringField({
			required: true,
			nullable: false,
			blank: true,
			initial: '',
			label: 'NIMBLE.rules.offerToNearby.successText',
			hint: 'NIMBLE.rules.offerToNearby.resultHint',
		}),
		failureText: new fields.StringField({
			required: true,
			nullable: false,
			blank: true,
			initial: '',
			label: 'NIMBLE.rules.offerToNearby.failureText',
			hint: 'NIMBLE.rules.offerToNearby.resultHint',
		}),
		useOnPlacement: new fields.BooleanField({
			required: true,
			nullable: false,
			initial: false,
			label: 'NIMBLE.rules.offerToNearby.useOnPlacement',
			hint: 'NIMBLE.rules.offerToNearby.useOnPlacementHint',
		}),
		usesPerCreature: new fields.NumberField({
			required: true,
			nullable: false,
			initial: 1,
			integer: true,
			min: 1,
			label: 'NIMBLE.rules.offerToNearby.usesPerCreature.label',
			hint: 'NIMBLE.rules.offerToNearby.usesPerCreature.hint',
		}),
		replaces: new fields.StringField({
			required: true,
			nullable: false,
			blank: false,
			initial: 'attack' satisfies OfferReplaces,
			choices: () =>
				Object.fromEntries(
					OFFER_REPLACES.map((key) => [key, `NIMBLE.rules.offerToNearby.replaces.${key}`]),
				),
			label: 'NIMBLE.rules.offerToNearby.replaces.label',
			hint: 'NIMBLE.rules.offerToNearby.replaces.hint',
		}),
		type: new fields.StringField({ required: true, nullable: false, initial: 'offerToNearby' }),
	};
}

declare namespace OfferToNearbyRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/**
 * Offers this item to the creatures standing near its holder.
 *
 * Nothing is copied onto anybody: who may use it is worked out from where the tokens are when the
 * sheet is read, so a creature that walks into range gets the offer and one that walks out loses
 * it. Stompy is the published case ("ANY creature within 6 spaces of Stompy can use this ability
 * once instead of an attack"), and "any" means any, enemies included.
 */
class OfferToNearbyRule extends NimbleBaseRule<OfferToNearbyRule.Schema> {
	static override group = 'grants';
	static override description = 'NIMBLE.rules.offerToNearby.description';
	static override icon = 'fa-solid fa-hand-point-right';

	declare range: string;
	declare whoMayUse: OfferWhoMayUse;
	declare checkSkill: SkillKeyType | null;
	declare checkDc: string;
	declare sheetText: string;
	declare successText: string;
	declare failureText: string;
	declare useOnPlacement: boolean;
	declare usesPerCreature: number;
	declare replaces: OfferReplaces;

	static override defineSchema(): OfferToNearbyRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(
			new Map([
				['range', 'string'],
				['whoMayUse', 'string'],
				['replaces', 'string'],
			]),
		);
	}

	/** The DC of the check the offer asks for, or null when it asks for none. */
	resolvedCheckDc(): number | null {
		if (this.checkDc.trim() === '') return null;
		const resolved = Number(this.resolveFormula(this.checkDc));
		return Number.isFinite(resolved) ? Math.trunc(resolved) : null;
	}

	/** The range in spaces, against the holder rather than the creature being offered the item. */
	resolvedRange(): number {
		const resolved = Number(this.resolveFormula(this.range));
		return Number.isFinite(resolved) ? Math.max(0, Math.trunc(resolved)) : 0;
	}
}

export { OfferToNearbyRule };
