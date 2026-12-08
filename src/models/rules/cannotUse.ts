import { actorTransformIdOf } from '../../utils/actorTransformation/actorTransformPart.js';
import { holdsActorTransform } from '../../utils/actorTransformation/currentActorTransform.js';
import { CANNOT_USE_PATH } from '../../utils/heroicActions/cannotUse.js';
import {
	getHeroicReactionLabelKey,
	HEROIC_REACTIONS,
	type HeroicReactionKey,
} from '../../utils/incomingReactions/heroicActions.js';
import { NimbleBaseRule } from './base.js';

function schema() {
	const { fields } = foundry.data;

	return {
		actions: new fields.ArrayField(
			new fields.StringField({
				required: true,
				nullable: false,
				blank: false,
				choices: () =>
					Object.fromEntries(HEROIC_REACTIONS.map((key) => [key, getHeroicReactionLabelKey(key)])),
			}),
			{
				required: true,
				nullable: false,
				initial: [],
				label: 'NIMBLE.rules.cannotUse.actions.label',
				hint: 'NIMBLE.rules.cannotUse.actions.hint',
			},
		),
		type: new fields.StringField({ required: true, nullable: false, initial: 'cannotUse' }),
	};
}

declare namespace CannotUseRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/** Stops the creature from using the chosen reactions. The name of its item or effect is the reason. */
class CannotUseRule extends NimbleBaseRule<CannotUseRule.Schema> {
	static override group = 'conditions';
	static override description = 'NIMBLE.rules.cannotUse.description';
	static override icon = 'fa-solid fa-ban';

	declare actions: HeroicReactionKey[];

	static override defineSchema(): CannotUseRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(new Map([['actions', 'string[]']]));
	}

	override afterPrepareData(): void {
		if (!this.isOnActor) return;
		if (!this.test()) return;
		if (this.actions.length === 0) return;
		const parent = this.parentDocument as unknown as {
			id?: string | null;
			name?: string | null;
			system?: object | null;
			flags?: Record<string, Record<string, unknown> | undefined>;
		};
		const formId = holdsActorTransform(parent) ? (parent.id ?? null) : actorTransformIdOf(parent);
		this.pushToActorSystemArray(CANNOT_USE_PATH, {
			actions: [...this.actions],
			source: parent.name ?? '',
			...(formId ? { formId } : {}),
		});
	}
}

export { CannotUseRule };
