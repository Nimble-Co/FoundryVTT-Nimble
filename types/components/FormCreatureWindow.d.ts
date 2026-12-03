import type { FormCreatureAnswers, FormQuestion } from '#types/transformation.d.ts';

export interface FormCreatureWindowProps {
	dialog: { submitActivation(picks: FormCreatureAnswers): void; close(): void };
	title: string;
	questions: FormQuestion[];
}
