import { withWidget } from './_widgetOption.js';
import { NimbleBaseRule } from './base.js';

export interface SummonCommandModifier {
	summonIdentifier: string;
	dieFaces: number | null;
	reachBonus: number;
	sacrificeLabel: string | null;
	summonOnMaxUuid: string;
}

function schema() {
	const { fields } = foundry.data;
	const keys = 'NIMBLE.rules.modifySummonCommand.';
	return {
		type: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'modifySummonCommand',
		}),
		summonIdentifier: new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			label: `${keys}identifier`,
			hint: `${keys}identifierHint`,
		}),
		dieFaces: new fields.NumberField({
			integer: true,
			min: 2,
			nullable: true,
			initial: null,
			label: `${keys}faces`,
			hint: `${keys}facesHint`,
		}),
		reachBonus: new fields.NumberField({
			integer: true,
			nullable: false,
			initial: 0,
			label: `${keys}reach`,
		}),
		sacrifice: new fields.BooleanField({
			initial: false,
			label: `${keys}sacrifice`,
			hint: `${keys}sacrificeHint`,
		}),
		summonOnMaxUuid: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				blank: true,
				initial: '',
				label: `${keys}onMax`,
				hint: `${keys}onMaxHint`,
				widget: 'documentUuid',
				documentTypes: ['Item'],
			}),
		),
	};
}

type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;

export class ModifySummonCommandRule extends NimbleBaseRule<Schema> {
	static override group = 'bonuses';
	static override description = 'NIMBLE.rules.modifySummonCommand.description';
	static override icon = 'fa-solid fa-people-group';

	declare summonIdentifier: string;
	declare dieFaces: number | null;
	declare reachBonus: number;
	declare sacrifice: boolean;
	declare summonOnMaxUuid: string;

	static override defineSchema(): Schema {
		return { ...NimbleBaseRule.defineSchema(), ...schema() };
	}

	override afterPrepareData(): void {
		if (!this.isOnActor || !this.test() || !this.summonIdentifier.trim()) return;
		this.pushToActorSystemArray<SummonCommandModifier>('summonCommandModifiers', {
			summonIdentifier: this.summonIdentifier.trim(),
			dieFaces: this.dieFaces,
			reachBonus: this.reachBonus,
			sacrificeLabel: this.sacrifice ? this.label || this.parentDocument.name : null,
			summonOnMaxUuid: this.summonOnMaxUuid,
		});
	}
}
