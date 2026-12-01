import type { NimbleChatMessage } from '#documents/chatMessage.ts';
import { nameOnCard } from '#utils/chat/cardLook.js';
import { useTargetChanges } from '../utils/useTargetChanges.svelte.ts';
import { ricochetLineOf } from './ricochetViewerLine.ts';

export function createRicochetLineState(getMessage: () => NimbleChatMessage | undefined) {
	const targetChanges = useTargetChanges();
	let busy = $state(false);

	const line = $derived.by(() => {
		void targetChanges.version;
		const card = getMessage()?.reactive;
		if (!card) return null;
		const targets = Array.from(game.user?.targets ?? []).map((token) => ({
			uuid: token.document.uuid ?? '',
			name: token.document.name,
		}));
		return ricochetLineOf(card, {
			targets,
			isGM: game.user?.isGM === true,
			names: (tokenUuid) => nameOnCard(card, tokenUuid),
		});
	});

	async function act() {
		const messageDocument = getMessage();
		const action = line?.action;
		if (!messageDocument || !action || busy) return;
		busy = true;
		try {
			if (action.kind === 'apply')
				await messageDocument.cardRicochet.applyDamage(action.targetUuid);
			else await messageDocument.cardRicochet.setTarget(action.targetUuid);
		} finally {
			busy = false;
		}
	}

	return {
		get line() {
			return line;
		},
		get busy() {
			return busy;
		},
		act,
	};
}
