import { userItemDescription } from '#utils/documents/userItemDescription.js';
import localize from '#utils/localize.js';
import type { NimbleObjectItem } from '../../../documents/item/object.js';
import prepareObjectMetadata from '../metaData/prepareObjectMetadata.js';
import prepareEmbeddedDocumentTooltipDescription from './prepareEmbeddedDocumentTooltipDescription.js';
import prepareEmbeddedDocumentTooltipHeader from './prepareEmbeddedDocumentTooltipHeader.js';
import prepareWeaponTooltipTags from './prepareWeaponTooltipTags.js';

export default async function prepareObjectTooltip(item: NimbleObjectItem): Promise<string> {
	const metadata = prepareObjectMetadata(item);

	const components: (string | null)[] = [prepareEmbeddedDocumentTooltipHeader(item, metadata)];

	if (item.system.objectType === 'weapon') components.push(prepareWeaponTooltipTags(item));

	components.push(
		await prepareEmbeddedDocumentTooltipDescription(
			userItemDescription(item) || localize('NIMBLE.objectTooltip.noDescription'),
			localize('NIMBLE.objectTooltip.description'),
			item,
		),
	);

	return components.filter(Boolean).join('');
}
