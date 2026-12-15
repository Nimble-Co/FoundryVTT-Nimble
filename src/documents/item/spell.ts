import { SYSTEM_ID } from '#system';
import type { UseCosts } from '#types/costReceipt.d.ts';
import type { PreparedUse } from '#types/preparedUse.d.ts';
import type { ResourceCost } from '#types/resourceCost.d.ts';
import type { ResolvedSpellCost, SpellCostFailure } from '#types/spellCost.d.ts';
import { refuseUnusable } from '#utils/actorTransformation/refuseUnusable.js';
import { CHAOS_INVOKED_FLAG, CHAOS_TICKED_FLAG, invokeChaos } from '#utils/chaos/invokeChaos.js';
import { consumeOnResolvedItemUse } from '#utils/chargePool/chargePoolConsume.js';
import { NOT_AN_ATTACK_FLAG } from '#utils/combat/rushedAttacks.js';
import type { ItemActivationManager } from '../../managers/ItemActivationManager.js';
import type { NimbleSpellData } from '../../models/item/SpellDataModel.js';
import {
	isResourceSpendingAutomationEnabled,
	isRuleAutomationEnabled,
} from '../../settings/automationSettings.js';
import { askOnce } from '../../utils/cost/askOnce.js';
import confirmUsingBeyond from '../../utils/cost/confirmUsingBeyond.js';
import enrichDocumentHTML from '../../utils/documents/enrichDocumentHTML.js';
import localize from '../../utils/localize.js';
import { postArcanaCastCheck, rollArcanaCastCheck } from '../../utils/spell/arcanaCastCheck.js';
import confirmSpellOverdraft from '../../utils/spell/confirmSpellOverdraft.js';
import { previewOverdraftDamage } from '../../utils/spell/spellCost.js';
import {
	approveCastCosts,
	type CastStop,
	spendCastCosts,
} from '../../utils/spell/spendCastCosts.js';
import { wandCheckOf } from '../../utils/spell/wandCheck.js';
import { NimbleBaseItem } from './base.svelte.js';

interface Caster {
	activateItem(id: string, options: ItemActivationManager.ActivationOptions): Promise<unknown>;
}

/** Cast the spell again at the same tier, free of mana, as an option asked. */
async function castFreeCopy(
	spell: NimbleSpellItem,
	{ upcast, freeCopy }: ItemActivationManager.UseChoices,
): Promise<void> {
	const { id } = spell;
	const actor = spell.actor as Caster | null;
	if (!id || !actor) return;
	await actor.activateItem(id, {
		fastForward: true,
		countsAsAttack: false,
		free: {
			of: ['mana'],
			reason: {
				key: 'NIMBLE.rules.useItemFree.cardLine',
				data: {
					trigger: { key: 'NIMBLE.useOptions.copyReason' },
					feature: freeCopy,
				},
			},
		},
		...(upcast
			? { upcast: { manaToSpend: upcast.manaSpent, choiceIndex: upcast.choiceIndex } }
			: {}),
	});
}

/** Show why the cast is stopped. A caster who declined gets no notice. */
function reportCastStop(spellName: string, { notice, failure }: CastStop): void {
	if (notice) ui.notifications?.error(notice);
	if (!failure) return;
	const messageKeys: Record<SpellCostFailure['code'], string> = {
		poolMissing: 'NIMBLE.charges.notifications.poolMissing',
		insufficientCharges: 'NIMBLE.charges.notifications.insufficient',
		insufficientMana: CONFIG.NIMBLE.spellNotifications.insufficientMana,
	};
	ui.notifications?.error(
		localize(messageKeys[failure.code], {
			item: spellName,
			pool: failure.poolLabel,
			required: String(failure.required),
			available: String(failure.available),
		}),
	);
}

/** The Chaos Table rolls now: the cast invokes chaos and Feature Effects are on. */
function chaosRollsNow(chosen: ItemActivationManager.UseChoices): boolean {
	return chosen.invokesChaos && isRuleAutomationEnabled();
}

export class NimbleSpellItem extends NimbleBaseItem<'spell'> {
	declare system: NimbleSpellData;

	override _populateBaseTags() {
		super._populateBaseTags();

		if (this.system.school) this.tags.add(`school:${this.system.school}`);
		this.system.properties.selected?.forEach((p) => {
			this.tags.add(`property:${p}`);
		});

		if (!this.tags.has('property:utility')) this.tags.add(`tier:${this.system.tier}`);
	}

	override _populateDerivedTags() {
		super._populateDerivedTags();
	}

	/**
	 * A Granted Spell whose grant asks the wand check: a hero without the Wands proficiency rolls a
	 * DC 10 + tier Arcana check after the cast window and the cost checks, so an empty wand or a
	 * refused cast never rolls. Once the check is rolled, the charge is spent: a failure casts
	 * nothing but spends the actions, and a success finishes the cast.
	 */
	override async prepareUse(
		options: ItemActivationManager.ActivationOptions = {},
	): Promise<PreparedUse | null> {
		const { actor } = this;
		const check = actor && !options.executeMacro ? wandCheckOf(actor as never, this) : null;
		const cast = await super.prepareUse(options);
		if (!cast || !check) return cast;

		const rolled = await rollArcanaCastCheck(actor, {
			checkHint: localize('NIMBLE.wandCheck.checkHint', { dc: String(check.dc) }),
			use: 'a wand',
		});
		// A Form can start while the window is open.
		if (!rolled || refuseUnusable(actor, this)) return null;

		return {
			...cast,
			finish: async () => {
				const { passed, card } = await postArcanaCastCheck(actor, rolled, {
					dc: check.dc,
					flavor: this.name ?? '',
					passed: localize('NIMBLE.wandCheck.passed', { dc: String(check.dc) }),
					failed: localize('NIMBLE.wandCheck.failed', { dc: String(check.dc) }),
					flags: {
						[SYSTEM_ID]: {
							[NOT_AN_ATTACK_FLAG]: true,
							...(cast.actionCostChanges?.length
								? { actionCostChanges: cast.actionCostChanges }
								: {}),
						},
					},
				});
				if (passed) return cast.finish();
				if (isResourceSpendingAutomationEnabled()) {
					await consumeOnResolvedItemUse(this as unknown as Item);
				}
				// The hero spent the cast's actions on the try, which is no attack: the check card is the use's card.
				return card;
			},
		};
	}

	/** `manaSpent`: the mana the cast spends on the spell. An option's mana is not in it. */
	protected override _useContext(
		chosen: ItemActivationManager.UseChoices,
	): Record<string, unknown> {
		return { upcast: chosen.upcast, manaSpent: chosen.castManaSpent };
	}

	/**
	 * The choice step resolved what this cast costs (cantrips are free), against the
	 * tier actually cast. The seam decides whether the cost is mana or a
	 * class-declared pool, and honours the resource spending automation setting.
	 * The Spend or Sacrifice costs and the options turned on are checked and spent
	 * in the same step.
	 */
	protected override _costsOfUse({ costs }: ItemActivationManager.UseChoices): UseCosts {
		const { actor, name } = this;
		if (!actor) {
			return {
				approve: async () => true,
				spend: async () => ({ receipts: [], taken: [], beyond: [] }),
			};
		}
		const spellCost: ResolvedSpellCost =
			this.system.tier > 0 ? (costs.spell ?? { type: 'none' }) : { type: 'none' };
		const request = {
			confirmOverdraft: askOnce((available: number) =>
				confirmSpellOverdraft({
					spellName: name,
					cost: spellCost,
					available,
					damage: previewOverdraftDamage(actor, spellCost),
				}),
			),
			costs: costs.resources,
			pools: costs.pools,
			confirmBeyond: askOnce((costs: ResourceCost[]) => confirmUsingBeyond(actor, costs)),
		};

		return {
			approve: async () => {
				const approval = await approveCastCosts(actor, spellCost, request);
				if ('stop' in approval) reportCastStop(name, approval.stop);
				return !('stop' in approval);
			},
			spend: async () => {
				const payment = await spendCastCosts(actor, spellCost, request);
				if (!payment.paid) {
					reportCastStop(name, payment);
					return null;
				}
				return {
					receipts: [...(payment.receipt ? [payment.receipt] : []), ...(payment.receipts ?? [])],
					taken: payment.taken ?? [],
					beyond: payment.beyond ?? [],
				};
			},
		};
	}

	/** A healing spell with no target picked heals no one: the caster picks the target. */
	protected override _healsSelfWithNoTarget(): boolean {
		return false;
	}

	protected override async _afterUse(
		card: ChatMessage | null,
		chosen: ItemActivationManager.UseChoices,
	): Promise<void> {
		if (card && chaosRollsNow(chosen) && this.actor) {
			await invokeChaos(this.actor as never, card.id);
		}
		if (chosen.freeCopy) await castFreeCopy(this, chosen);
	}

	override async prepareChatCardData(
		_options: ItemActivationManager.ActivationOptions = {},
		chosen?: ItemActivationManager.UseChoices,
	) {
		const showDescription = this.system.activation.showDescription;
		const baseEffect = await enrichDocumentHTML(this.system.description.baseEffect, this);

		const higherLevelEffect = await enrichDocumentHTML(
			this.system.description.higherLevelEffect,
			this,
		);

		const upcastEffect = await enrichDocumentHTML(this.system.description.upcastEffect, this);

		return {
			...(chosen?.invokesChaos
				? {
						flags: {
							[SYSTEM_ID]: {
								[chaosRollsNow(chosen) ? CHAOS_INVOKED_FLAG : CHAOS_TICKED_FLAG]: true,
							},
						},
					}
				: {}),
			system: {
				actorName: this.actor?.name ?? game?.user?.name ?? '',
				description: {
					baseEffect: showDescription ? baseEffect : '',
					higherLevelEffect: showDescription ? higherLevelEffect : '',
					upcastEffect: showDescription ? upcastEffect : '',
				},
				img: this.img ?? 'icons/svg/explosion.svg',
				tier: this.system.tier,
				school: this.system.school,
				spellName: this.name,
				upcast: chosen?.upcast,
				castManaSpent: chosen?.castManaSpent ?? 0,
				optionNotes: chosen?.optionNotes ?? [],
			},
			type: 'spell',
		};
	}
}
