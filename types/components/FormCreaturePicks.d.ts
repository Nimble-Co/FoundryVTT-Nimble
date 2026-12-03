import type { FormCreatureAnswers, FormQuestion } from '#types/transformation.d.ts';

export interface FormCreaturePicksProps {
	questions: FormQuestion[];
	/** The uuid of the picked creature, by the id of each node. */
	picks: FormCreatureAnswers;
	onpick(nodeId: string, uuid: string): void;
}

export interface FormCreatureWindowProps {
	dialog: { submitActivation(picks: FormCreatureAnswers): void; close(): void };
	title: string;
	questions: FormQuestion[];
}
