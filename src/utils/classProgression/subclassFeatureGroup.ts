import { identifierFromName } from '../documents/identifierFromName.js';

/** The `system.group` of a subclass's features: the subclass name in Identifier form. */
export default function subclassFeatureGroup(subclassName: string): string {
	return identifierFromName(subclassName);
}
