import type { FormAnswers, FormQuestion } from '#types/transformation.d.ts';

export interface FormCreatureWindowProps {
	dialog: { submitActivation(answers: FormAnswers): void; close(): void };
	title: string;
	questions: FormQuestion[];
}
