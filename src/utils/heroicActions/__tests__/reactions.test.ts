import {
	createHeroicCharacter,
	createHeroicCombatant,
	heroicGlobals,
	resetHeroicGlobals,
	setActionTracking,
	setHeroicCombat,
	targetToken,
} from '../../../../tests/fixtures/heroicActions.js';

const rollUnarmedStrikeMock = vi.fn();
const openOnNewestCardMock = vi.fn();

// Setup loads this module through game.ts, so a hoisted vi.mock would miss it.
let reactions: typeof import('../reactions.ts');

beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../unarmedStrike.js', () => ({ rollUnarmedStrike: rollUnarmedStrikeMock }));
	vi.doMock('#utils/defend/openDefendWindow.js', () => ({
		openDefendWindowOnNewestCard: openOnNewestCardMock,
	}));
	reactions = await import('../reactions.ts');
});

function inCombat(options: Parameters<typeof createHeroicCombatant>[1] = {}) {
	const activateItem = vi.fn().mockResolvedValue({ id: 'weapon-card' });
	const actor = createHeroicCharacter({ activateItem });
	const combatant = createHeroicCombatant(actor, options);
	const useHeroicReactions = vi.fn().mockResolvedValue(true);
	setHeroicCombat(combatant, { useHeroicReactions });
	return { actor, combatant, activateItem, useHeroicReactions };
}

describe('heroic reactions', () => {
	let restore: () => void;

	beforeEach(() => {
		restore = resetHeroicGlobals();
		rollUnarmedStrikeMock.mockReset();
		openOnNewestCardMock.mockReset().mockResolvedValue(null);
	});

	afterEach(() => restore());

	describe('useChatReaction', () => {
		it('opens the Defend window on the newest attack card, and posts no Defend card', async () => {
			const { actor, useHeroicReactions } = inCombat();
			openOnNewestCardMock.mockResolvedValue(true);

			expect(await reactions.useChatReaction(actor, 'interposeAndDefend')).toBe(true);

			expect(openOnNewestCardMock).toHaveBeenCalledWith(actor, 'both');
			expect(useHeroicReactions).not.toHaveBeenCalled();
			expect(ChatMessage.create).not.toHaveBeenCalled();
		});

		it('does not open the Defend window for Help', async () => {
			const { actor } = inCombat();

			await reactions.useChatReaction(actor, 'help');

			expect(openOnNewestCardMock).not.toHaveBeenCalled();
		});

		it.each([
			[null, false, false],
			['normal', true, false],
			['Item.companion:protect', true, true],
		] as const)(
			'resolves the standalone Defend choice %s before spending',
			async (choice, used, protectedHero) => {
				const { actor, useHeroicReactions } = inCombat();
				const option = {
					id: 'protect',
					label: 'Protect Me!',
					type: 'defendOption',
					way: 'withDefend',
					attackDelivery: 'any',
					outcome: 'miss',
					reminder: 'Move away.',
					optionCost: { chargePoolIdentifier: '' },
					appliesTo: () => true,
					attackOffer: () => null,
					parentDocument: { uuid: 'Item.companion' },
				};
				Object.assign(actor, { rules: [option] });
				const wait = vi.fn().mockResolvedValue(choice);
				vi.stubGlobal('foundry', {
					...foundry,
					utils: { ...foundry.utils, escapeHTML: (text: string) => text },
					applications: { api: { DialogV2: { wait } } },
				});
				try {
					expect(await reactions.useChatReaction(actor, 'defend')).toBe(used);
					expect(wait).toHaveBeenCalledOnce();
					expect(useHeroicReactions).toHaveBeenCalledTimes(used ? 1 : 0);
					expect(ChatMessage.create).toHaveBeenCalledTimes(used ? 1 : 0);
					if (used)
						expect(heroicGlobals().ChatMessage.create.mock.calls[0][0].system).toMatchObject(
							protectedHero
								? { armorValue: null, defendLabel: 'Protect Me!', defendNote: expect.any(String) }
								: { armorValue: 15 },
						);
				} finally {
					vi.unstubAllGlobals();
				}
			},
		);

		it('uses Defend and posts the defend card with the armor value', async () => {
			const { actor, combatant, useHeroicReactions } = inCombat();

			expect(await reactions.useChatReaction(actor, 'defend')).toBe(true);

			expect(useHeroicReactions).toHaveBeenCalledWith(combatant.id, ['defend'], undefined);
			expect(ChatMessage.create).toHaveBeenCalledWith(
				expect.objectContaining({
					type: 'reaction',
					system: expect.objectContaining({ reactionType: 'defend', armorValue: 15, targets: [] }),
				}),
			);
		});

		it('posts interpose before defend for the combined reaction', async () => {
			const { actor, useHeroicReactions } = inCombat();
			heroicGlobals().game.user.targets = new Set([targetToken('Scene.s.Token.ally')]);

			expect(await reactions.useChatReaction(actor, 'interposeAndDefend')).toBe(true);

			expect(useHeroicReactions).toHaveBeenCalledWith(
				'heroic-combatant',
				['interpose', 'defend'],
				undefined,
			);
			expect(ChatMessage.create).toHaveBeenNthCalledWith(
				1,
				expect.objectContaining({
					system: expect.objectContaining({
						reactionType: 'interpose',
						targets: ['Scene.s.Token.ally'],
					}),
				}),
			);
			expect(ChatMessage.create).toHaveBeenNthCalledWith(
				2,
				expect.objectContaining({
					system: expect.objectContaining({ reactionType: 'defend' }),
				}),
			);
		});

		it("puts the hero's attack lines from Interpose rules on the Interpose card", async () => {
			const { actor } = inCombat();
			vi.stubGlobal('fromUuidSync', () => null);
			onTestFinished(() => {
				vi.unstubAllGlobals();
			});
			Object.assign(actor, {
				uuid: 'Actor.heroic-actor',
				items: [
					{
						uuid: 'Actor.heroic-actor.Item.quickstrike',
						name: 'Quickstrike',
						rules: new Map([
							[
								'strike',
								{
									type: 'grantActivation',
									id: 'strike',
									trigger: 'onInterpose',
									weaponKind: 'unarmed',
									free: true,
									appliesTo: () => true,
								},
							],
						]),
					},
				],
			});

			await reactions.useChatReaction(actor, 'interposeAndDefend');

			expect(ChatMessage.create).toHaveBeenNthCalledWith(
				1,
				expect.objectContaining({
					system: expect.objectContaining({
						reactionType: 'interpose',
						grantedActionOffers: [
							expect.objectContaining({
								targetActorUuid: 'Actor.heroic-actor',
								label: 'Quickstrike',
								weaponKind: 'unarmed',
							}),
						],
					}),
				}),
			);
			expect(ChatMessage.create).toHaveBeenNthCalledWith(
				2,
				expect.objectContaining({
					system: expect.not.objectContaining({ grantedActionOffers: expect.anything() }),
				}),
			);
		});

		it('posts the help card with the targets', async () => {
			const { actor } = inCombat();
			heroicGlobals().game.user.targets = new Set([targetToken('Scene.s.Token.ally')]);

			expect(await reactions.useChatReaction(actor, 'help')).toBe(true);

			expect(ChatMessage.create).toHaveBeenCalledWith(
				expect.objectContaining({
					system: expect.objectContaining({
						reactionType: 'help',
						targets: ['Scene.s.Token.ally'],
					}),
				}),
			);
		});

		it('warns and posts nothing outside combat', async () => {
			const actor = createHeroicCharacter();

			expect(await reactions.useChatReaction(actor, 'defend')).toBe(false);

			expect(ui.notifications.warn).toHaveBeenCalled();
			expect(ChatMessage.create).not.toHaveBeenCalled();
		});

		it('does not ask about actions with action tracking off', async () => {
			setActionTracking(false);
			const { actor, combatant, useHeroicReactions } = inCombat({ currentActions: 0 });

			expect(await reactions.useChatReaction(actor, 'defend')).toBe(true);

			expect(foundry.applications.api.DialogV2.confirm).not.toHaveBeenCalled();
			expect(useHeroicReactions).toHaveBeenCalledWith(combatant.id, ['defend'], undefined);
		});
	});

	describe('a Cannot use rule', () => {
		const stopped = (actions: string[]) => {
			const activateItem = vi.fn().mockResolvedValue({ id: 'weapon-card' });
			const actor = createHeroicCharacter({
				activateItem,
				system: {
					attributes: { armor: { value: 15 } },
					cannotUse: [{ actions, source: 'Heavy Chains' }],
				},
			});
			// A real actor's `reactive` is the actor itself.
			Object.assign(actor, { reactive: actor });
			const combatant = createHeroicCombatant(actor);
			const useHeroicReactions = vi.fn().mockResolvedValue(true);
			setHeroicCombat(combatant, { useHeroicReactions });
			return { actor, activateItem, useHeroicReactions };
		};

		it('refuses the reaction with its reason, and spends and posts nothing', async () => {
			const { actor, useHeroicReactions } = stopped(['defend', 'help']);

			expect(await reactions.useChatReaction(actor, 'defend')).toBe(false);
			expect(await reactions.useChatReaction(actor, 'help')).toBe(false);

			expect(ui.notifications.warn).toHaveBeenCalledWith('Heavy Chains: you cannot use Defend.');
			expect(ui.notifications.warn).toHaveBeenCalledWith('Heavy Chains: you cannot use Help.');
			expect(openOnNewestCardMock).not.toHaveBeenCalled();
			expect(useHeroicReactions).not.toHaveBeenCalled();
			expect(ChatMessage.create).not.toHaveBeenCalled();
		});

		it('refuses Interpose and Defend when only one of them is stopped', async () => {
			const { actor } = stopped(['defend']);

			expect(await reactions.useChatReaction(actor, 'interposeAndDefend')).toBe(false);

			expect(openOnNewestCardMock).not.toHaveBeenCalled();
		});

		it('lets the creature use a reaction that the rule does not stop', async () => {
			const { actor } = stopped(['defend']);
			openOnNewestCardMock.mockResolvedValue(true);

			expect(await reactions.useChatReaction(actor, 'interpose')).toBe(true);
		});

		it('refuses an Opportunity Attack before the roll, also outside combat', async () => {
			const { actor, activateItem, useHeroicReactions } = stopped(['opportunityAttack']);

			expect(await reactions.useOpportunityAttack(actor, 'weapon-1')).toBe(false);

			expect(ui.notifications.warn).toHaveBeenCalledWith(
				'Heavy Chains: you cannot use Opportunity Attack.',
			);
			expect(activateItem).not.toHaveBeenCalled();
			expect(useHeroicReactions).not.toHaveBeenCalled();
		});

		it('refuses at the confirmation step that the macro uses', async () => {
			const { actor } = stopped(['opportunityAttack']);

			expect(
				await reactions.checkReactionConfirmation(
					actor,
					['opportunityAttack'],
					'Opportunity Attack',
				),
			).toEqual({ confirmed: false, force: false });
		});
	});

	describe('useOpportunityAttack', () => {
		it('rolls the weapon at disadvantage, then uses the reaction', async () => {
			const { actor, combatant, activateItem, useHeroicReactions } = inCombat();

			expect(await reactions.useOpportunityAttack(actor, 'weapon-1')).toBe(true);

			expect(activateItem).toHaveBeenCalledWith('weapon-1', {
				rollMode: -1,
				opportunityAttack: true,
				skipActionDeduction: true,
			});
			expect(useHeroicReactions).toHaveBeenCalledWith(
				combatant.id,
				['opportunityAttack'],
				undefined,
			);
			expect(activateItem.mock.invocationCallOrder[0]).toBeLessThan(
				useHeroicReactions.mock.invocationCallOrder[0],
			);
		});

		it('does not use the reaction when the weapon roll is cancelled', async () => {
			const { actor, activateItem, useHeroicReactions } = inCombat();
			activateItem.mockResolvedValue(null);

			expect(await reactions.useOpportunityAttack(actor, 'weapon-1')).toBe(false);

			expect(useHeroicReactions).not.toHaveBeenCalled();
		});

		it('rolls an unarmed strike at disadvantage with no weapon', async () => {
			const { actor, combatant, activateItem, useHeroicReactions } = inCombat();
			rollUnarmedStrikeMock.mockResolvedValue(true);

			expect(await reactions.useOpportunityAttack(actor, null)).toBe(true);

			expect(activateItem).not.toHaveBeenCalled();
			expect(rollUnarmedStrikeMock).toHaveBeenCalledWith(actor, {
				rollMode: -1,
				opportunityAttack: true,
			});
			expect(useHeroicReactions).toHaveBeenCalledWith(
				combatant.id,
				['opportunityAttack'],
				undefined,
			);
		});

		it('forces a confirmed soft-blocked reaction', async () => {
			const { actor, combatant, useHeroicReactions } = inCombat({
				opportunityAttackAvailable: false,
			});

			expect(await reactions.useOpportunityAttack(actor, 'weapon-1')).toBe(true);

			expect(foundry.applications.api.DialogV2.confirm).toHaveBeenCalledTimes(1);
			expect(useHeroicReactions).toHaveBeenCalledWith(combatant.id, ['opportunityAttack'], {
				force: true,
			});
		});

		it('stops before the roll when the confirmation is declined', async () => {
			const { actor, activateItem, useHeroicReactions } = inCombat({
				opportunityAttackAvailable: false,
			});
			heroicGlobals().foundry.applications.api.DialogV2.confirm.mockResolvedValue(false);

			expect(await reactions.useOpportunityAttack(actor, 'weapon-1')).toBe(false);

			expect(activateItem).not.toHaveBeenCalled();
			expect(useHeroicReactions).not.toHaveBeenCalled();
		});

		it('warns and rolls nothing outside combat', async () => {
			const activateItem = vi.fn();
			const actor = createHeroicCharacter({ activateItem });

			expect(await reactions.useOpportunityAttack(actor, 'weapon-1')).toBe(false);

			expect(ui.notifications.warn).toHaveBeenCalledWith(
				expect.stringContaining(
					game.i18n.localize('NIMBLE.ui.heroicActions.reactions.opportunity.label'),
				),
			);
			expect(activateItem).not.toHaveBeenCalled();
		});
	});
});
