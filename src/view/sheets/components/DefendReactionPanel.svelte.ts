import type { ReactionPanelStateOptions } from '#types/components/ReactionPanel.d.ts';
import { openDefendWindowOnNewestCard } from '#utils/defend/openDefendWindow.js';
import { standaloneDefend } from '#utils/defend/standaloneDefend.js';
import { refuseIfCannotUse } from '#utils/heroicActions/cannotUse.js';
import showReactionConfirmation from '#utils/incomingReactions/showReactionConfirmation.js';
import localize from '#utils/localize.js';
import { getTargetedTokens, getTargetName } from '#utils/tokens/targeting.js';
import handleInterposeAndDefend from './handleInterposeAndDefend.js';

export function createDefendPanelState(options: ReactionPanelStateOptions) {
	const {
		getActor,
		getReactionDisabled,
		getDefendSpent,
		getNoActions,
		getIsActiveTurn,
		getOnUseReaction,
	} = options;

	// Targeting state
	let targetingVersion = $state(0);

	const availableTargets = $derived.by(() => {
		void targetingVersion;
		return getTargetedTokens(getActor().id ?? '');
	});

	const selectedTarget = $derived(availableTargets.length === 1 ? availableTargets[0] : null);

	const armorValue = $derived(getActor().reactive.system.attributes.armor.value ?? 0);

	// Set up hook listener for target changes
	$effect(() => {
		const hookId = Hooks.on('targetToken', () => {
			targetingVersion++;
		});
		return () => Hooks.off('targetToken', hookId);
	});

	async function handleDefend(): Promise<void> {
		if (refuseIfCannotUse(getActor(), ['defend'])) return;
		if (
			(await openDefendWindowOnNewestCard(getActor() as Actor.Implementation, 'defend')) !== null
		) {
			return;
		}

		const isDisabled = getReactionDisabled();

		if (isDisabled) {
			const defendSpent = getDefendSpent();
			const noActions = getNoActions();
			const isActiveTurn = getIsActiveTurn();
			const reactionName = localize('NIMBLE.ui.heroicActions.reactions.defend.label');

			const confirmed = await showReactionConfirmation({
				reactionName,
				spentReactionNames: reactionName,
				noActions,
				hasSpentReactions: defendSpent,
				isActiveTurn,
			});
			if (!confirmed) return;
		}

		const actor = getActor();
		const changes = await standaloneDefend(actor as Actor.Implementation, () =>
			isDisabled ? getOnUseReaction()({ force: true }) : getOnUseReaction()(),
		);
		if (!changes) return;
		const currentArmorValue = actor.reactive.system.attributes.armor.value ?? 0;
		const chatData = {
			author: game.user?.id,
			speaker: ChatMessage.getSpeaker({ actor }),
			type: 'reaction',
			system: {
				actorName: actor.name,
				actorType: actor.type,
				image: actor.img,
				permissions: actor.permission,
				rollMode: 0,
				reactionType: 'defend',
				armorValue: currentArmorValue,
				...changes,
				targets: [],
			},
		};
		await ChatMessage.create(chatData as unknown as ChatMessage.CreateData);
	}

	return {
		get availableTargets() {
			return availableTargets;
		},
		get selectedTarget() {
			return selectedTarget;
		},
		get armorValue() {
			return armorValue;
		},
		getTargetName,
		handleDefend,
		handleInterposeAndDefend: () => handleInterposeAndDefend(options),
	};
}
