import type { NimbleObjectItem } from '../../../documents/item/object.js';
import prepareObjectMetadata from '../metaData/prepareObjectMetadata.js';
import prepareEmbeddedDocumentTooltipDescription from './prepareEmbeddedDocumentTooltipDescription.js';
import prepareEmbeddedDocumentTooltipHeader from './prepareEmbeddedDocumentTooltipHeader.js';
import prepareWeaponTooltipTags from './prepareWeaponTooltipTags.js';

export default async function prepareObjectTooltip(item: NimbleObjectItem): Promise<string> {
	const metadata = prepareObjectMetadata(item);

	const components: (string | null)[] = [prepareEmbeddedDocumentTooltipHeader(item, metadata)];

	if (item.system.objectType === 'weapon') components.push(prepareWeaponTooltipTags(item));

	const description =
		item.system?.identified === false && !game.user?.isGM
			? item.system.description?.unidentified
			: item.system?.description?.public;

	components.push(
		await prepareEmbeddedDocumentTooltipDescription(
			description || 'No description available.',
			'Item Description',
			item,
		),
	);

	return components.filter(Boolean).join('');
}
