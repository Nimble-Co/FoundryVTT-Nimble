import localize from '../localize.js';
import type { SummonRules } from './summonRules.js';

export interface SummonRuleLine {
	/** The field this line describes, for keying a list. */
	field: string;
	label: string;
	value: string;
	/** The feature states no answer, so the table has to make the call. */
	asksGm: boolean;
}

const ASK_GM = 'NIMBLE.summons.askGm';

const choiceLine = (field: string, value: string | null): SummonRuleLine => ({
	field,
	label: localize(`NIMBLE.rules.summon.${field}.label`),
	value: value === null ? localize(ASK_GM) : localize(`NIMBLE.rules.summon.${field}.${value}`),
	asksGm: value === null,
});

const countLine = (field: string, value: number | null): SummonRuleLine => ({
	field,
	label: localize(`NIMBLE.rules.summon.${field}.label`),
	value: value === null ? localize(ASK_GM) : String(value),
	asksGm: value === null,
});

/**
 * One line per rule the feature states, for the summon's entry on the sheet.
 *
 * A line whose feature said nothing reads "Ask the GM" and is flagged, rather than being hidden or
 * shown as a zero. Nimble has no general summoning rule, so the gaps are the common case and the
 * table needs to see them.
 */
export default function describeSummonRules(
	rules: SummonRules,
	resolvedMax: number | null,
): SummonRuleLine[] {
	const lines = [
		choiceLine('presence', rules.presence),
		choiceLine('broughtIn', rules.broughtIn),
		choiceLine('controlInCombat', rules.controlInCombat),
		choiceLine('controlOutOfCombat', rules.controlOutOfCombat),
		choiceLine('turnTiming', rules.turnTiming),
		...(rules.commandMode ? [choiceLine('commandMode', rules.commandMode)] : []),
		countLine('commandCost', rules.commandCost),
		countLine('commandsPerTurn', rules.commandsPerTurn),
		countLine('actionsPerTurn', rules.actionsPerTurn),
		choiceLine('disposition', rules.disposition),
		choiceLine('onSceneChange', rules.onSceneChange),
		choiceLine('whenUncommanded', rules.whenUncommanded),
	];

	lines.push({
		field: 'maxActive',
		label: localize('NIMBLE.rules.summon.maxActive.label'),
		value:
			resolvedMax === null
				? localize('NIMBLE.summons.noCap')
				: localize('NIMBLE.summons.cap', { count: String(resolvedMax) }),
		asksGm: false,
	});

	const stated = rules.statedEnd.trim();
	const stays = rules.broughtIn === 'permanent';
	if (rules.endConditions.length === 0 && (stated || !stays)) {
		lines.push({
			field: 'endConditions',
			label: localize('NIMBLE.rules.summon.endConditions.label'),
			value: stated || localize(ASK_GM),
			asksGm: stated === '',
		});
	}

	return lines;
}
