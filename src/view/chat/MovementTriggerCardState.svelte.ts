import { nameOnCard } from '#utils/chat/cardLook.js';
import localize from '#utils/localize.js';
import calculateHeaderTextColor from '../dataPreparationHelpers/calculateHeaderTextColor.js';

interface TriggerSystem {
	name: string;
	image?: string;
	itemUuid: string;
	message: string;
	targets: string[];
	moverName?: string;
	spaces?: number;
	spacesThisTurn?: number | null;
	grantedActionOffers?: unknown[];
}

interface TriggerItem {
	id: string;
	isOwner: boolean;
	actor?: { activateItem(id: string): Promise<unknown> } | null;
}

interface TargetTokenDocument {
	id: string;
	object?: unknown;
}

interface TriggerMessage {
	reactive: {
		system: unknown;
		flags?: object;
		author?: { color?: Parameters<typeof calculateHeaderTextColor>[0] } | null;
	};
}

function spacesText(count: number): string {
	return localize(`NIMBLE.chat.movementTrigger.${count === 1 ? 'space' : 'spaces'}`, {
		count: String(count),
	});
}

function movementText(system: TriggerSystem): string {
	const mover = system.moverName || localize('NIMBLE.chat.movementTrigger.unknownMover');
	const spaces = spacesText(system.spaces ?? 0);
	if (system.spacesThisTurn === null || system.spacesThisTurn === undefined) {
		return localize('NIMBLE.chat.movementTrigger.movement', { mover, spaces });
	}
	return localize('NIMBLE.chat.movementTrigger.movementThisTurn', {
		mover,
		spaces,
		spacesThisTurn: spacesText(system.spacesThisTurn),
	});
}

function resolve<T>(uuid: string): T | null {
	if (!uuid) return null;
	return (fromUuidSync(uuid as Parameters<typeof fromUuidSync>[0], { strict: false }) ??
		null) as T | null;
}

export function createMovementTriggerCardState(getMessageDocument: () => TriggerMessage) {
	const system = $derived(getMessageDocument().reactive.system as TriggerSystem);
	const headerBackgroundColor = $derived(getMessageDocument().reactive.author?.color);
	const headerTextColor = $derived(calculateHeaderTextColor(headerBackgroundColor));

	const targetTokens = $derived(
		(system.targets ?? [])
			.map((uuid) => resolve<TargetTokenDocument>(uuid))
			.filter((token): token is TargetTokenDocument => token !== null),
	);
	/** The creatures, unless the card names its only one already as the mover. */
	const targetNames = $derived.by(() => {
		const card = getMessageDocument().reactive;
		const names = (system.targets ?? []).filter(resolve).map((uuid) => nameOnCard(card, uuid));
		return names.length === 1 && names[0] === system.moverName ? '' : names.join(', ');
	});
	const movement = $derived(movementText(system));

	const item = $derived(resolve<TriggerItem>(system.itemUuid));
	const canUse = $derived(item?.isOwner === true);
	const hasLines = $derived((system.grantedActionOffers?.length ?? 0) > 0);
	let using = $state(false);

	function targetCardTokens(): void {
		const layer = canvas?.tokens;
		if (!layer) return;
		// Only tokens drawn on the viewed scene can be targeted.
		const ids = targetTokens.filter((token) => token.object).map((token) => token.id);
		if (ids.length === 0) return;
		layer.setTargets(ids, { mode: 'replace' });
	}

	async function useItem(): Promise<void> {
		if (using || !item?.actor) return;
		using = true;
		try {
			targetCardTokens();
			await item.actor.activateItem(item.id);
		} catch (error) {
			console.error('Nimble | Failed to use the Movement trigger item:', error);
			ui.notifications?.error(
				localize('NIMBLE.chat.movementTrigger.useFailed', { name: system.name ?? '' }),
			);
		} finally {
			using = false;
		}
	}

	return {
		get system() {
			return system;
		},
		get headerBackgroundColor() {
			return headerBackgroundColor;
		},
		get headerTextColor() {
			return headerTextColor;
		},
		get targetNames() {
			return targetNames;
		},
		get movement() {
			return movement;
		},
		get canUse() {
			return canUse;
		},
		/** The card carries attack lines, which take the place of the use button. */
		get hasLines() {
			return hasLines;
		},
		get using() {
			return using;
		},
		useItem,
	};
}
