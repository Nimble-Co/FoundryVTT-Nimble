import { NimbleBaseRule } from './base.js';

/** Core's movement modes a player can set on a token in the Token HUD. */
const MOVEMENT_MODES = ['walk', 'fly', 'swim', 'burrow', 'climb', 'crawl', 'jump'] as const;

function modeChoices(): Record<string, string> {
	return {
		any: 'NIMBLE.rules.forcedMovementDistance.movementMode.choices.any',
		...Object.fromEntries(
			MOVEMENT_MODES.map((mode) => [mode, `TOKEN.MOVEMENT.ACTIONS.${mode}.label`]),
		),
	};
}

function schema() {
	const { fields } = foundry.data;

	return {
		multiplier: new fields.NumberField({
			required: true,
			nullable: false,
			min: 0,
			initial: 2,
			label: 'NIMBLE.rules.forcedMovementDistance.multiplier.label',
			hint: 'NIMBLE.rules.forcedMovementDistance.multiplier.hint',
		}),
		movementMode: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'any',
			choices: modeChoices,
			label: 'NIMBLE.rules.forcedMovementDistance.movementMode.label',
			hint: 'NIMBLE.rules.forcedMovementDistance.movementMode.hint',
		}),
		type: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'forcedMovementDistance',
		}),
	};
}

declare namespace ForcedMovementDistanceRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/**
 * Forced Movement moves the creature that has this rule `multiplier` times as far, read when the
 * push or pull is offered (`forcedMovementMultiplier`). The rule itself changes no data.
 */
class ForcedMovementDistanceRule extends NimbleBaseRule<ForcedMovementDistanceRule.Schema> {
	static override group = 'bonuses';
	static override description = 'NIMBLE.rules.forcedMovementDistance.description';
	static override icon = 'fa-solid fa-hand-back-fist';

	declare multiplier: number;
	declare movementMode: string;

	static override defineSchema(): ForcedMovementDistanceRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(
			new Map([
				['multiplier', 'number'],
				['movementMode', `'any' | ${MOVEMENT_MODES.map((mode) => `'${mode}'`).join(' | ')}`],
			]),
		);
	}
}

export { ForcedMovementDistanceRule };
