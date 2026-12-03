import type { FormCreatureAnswers, FormQuestion } from '#types/transformation.d.ts';

/** The first creature of each question: what a creature window starts with. */
export function firstPicks(questions: FormQuestion[]): FormCreatureAnswers {
	return Object.fromEntries(
		questions.map(({ nodeId, options }) => [nodeId, options[0]?.uuid ?? '']),
	);
}
