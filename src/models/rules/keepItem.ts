import { withWidget } from './_widgetOption.js';
import { NimbleBaseRule } from './base.js';

function schema() {
	const { fields } = foundry.data;

	return {
		uuid: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '',
				label: 'NIMBLE.rules.keepItem.uuid.label',
				hint: 'NIMBLE.rules.keepItem.uuid.hint',
				widget: 'documentUuid',
				documentTypes: ['Item'],
			}),
		),
		type: new fields.StringField({ required: true, nullable: false, initial: 'keepItem' }),
	};
}

declare namespace KeepItemRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/**
 * Gives the hero an item while the rule's predicate holds and takes it away when it stops. The sync
 * in `syncKeptItems` makes and deletes the item; the rule only says whether it runs now.
 */
class KeepItemRule extends NimbleBaseRule<KeepItemRule.Schema> {
	static override worksOnEffects = false;

	static override group = 'grants';
	static override description = 'NIMBLE.rules.keepItem.description';
	static override icon = 'fa-solid fa-link';

	declare uuid: string;

	static override defineSchema(): KeepItemRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(new Map([['uuid', 'string']]));
	}

	/** The rule keeps its item on the hero now. An Unusable item is left out by the caller. */
	get keepsNow(): boolean {
		if (this.invalid || !this.uuid || !this.item || !this.isOnActor) return false;
		return this.test(this.domainWith([...this.parentDomain]));
	}
}

export { KeepItemRule };
