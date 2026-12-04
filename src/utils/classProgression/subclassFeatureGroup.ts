/** The `system.group` of a subclass's features: the slug of the subclass name. */
export default function subclassFeatureGroup(subclassName: string): string {
	return subclassName.slugify({ strict: true });
}
