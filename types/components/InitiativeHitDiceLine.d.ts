import type { CardInitiativeHitDice } from '#types/initiativeHitDice.d.ts';

export interface InitiativeHitDiceLineProps {
	messageDocument: {
		id?: string | null;
		isAuthor?: boolean;
		reactive?: {
			system?: { initiativeHitDice?: CardInitiativeHitDice | null; actorUuid?: string | null };
		};
		system: { initiativeHitDice?: CardInitiativeHitDice | null; actorUuid?: string | null };
	};
}
