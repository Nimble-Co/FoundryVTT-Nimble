import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';
import { MigrationBase, type MigrationKind } from '../MigrationBase.js';

const FEATURE = 'Compendium.nimble.nimble-class-features.Item.';

interface ChooseOneFeature {
	sourceId: string;
	/** Trimmed and lower case, for a copy that carries no compendium id. */
	name: string;
	classIdentifier: string;
}

const FEATURES: ChooseOneFeature[] = [
	{
		sourceId: `${FEATURE}n6Df3QpL8sV1xR2M`,
		name: 'lifebinding spirit',
		classIdentifier: 'shepherd',
	},
	{
		sourceId: `${FEATURE}KQiBYDr1BBTE0iJq`,
		name: 'searing light',
		classIdentifier: 'shepherd',
	},
];

function nameOf(source: any): string {
	return typeof source.name === 'string' ? source.name.trim().toLowerCase() : '';
}

/**
 * Gives existing copies of the features that attack or heal the flag that asks which, so a use
 * rolls one of the two and never both. A Compendium Copy refresh cannot carry it: `false` counts
 * as a value there, so a copy that never stored the field holds neither the old nor the new one.
 */
class Migration124ChooseOneEffect extends MigrationBase {
	static override readonly version = 124;

	override readonly version = Migration124ChooseOneEffect.version;

	override readonly title = 'Attack or heal, not both';

	override readonly kind: MigrationKind = 'content';

	override async updateItem(source: any): Promise<void> {
		if (source.type !== 'feature' || !this.#matches(source)) return;

		const activation = source.system?.activation;
		if (!activation || activation.chooseOne === true) return;

		activation.chooseOne = true;
	}

	#matches(source: any): boolean {
		const sourceId = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(sourceId)) {
			return FEATURES.some((feature) => feature.sourceId === sourceId);
		}

		const name = nameOf(source);
		return FEATURES.some(
			(feature) => feature.name === name && feature.classIdentifier === source.system?.class,
		);
	}
}

export { Migration124ChooseOneEffect };
