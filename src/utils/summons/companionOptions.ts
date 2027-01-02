import type {
	CompanionChoice,
	OptionReleases,
} from '#utils/classProgression/planSubclassOptions.ts';
import { toSnapshotId } from '../../migration/compendiumSourceId.ts';

interface CompanionOption {
	id: string;
	label: string;
	grants: string[];
	companion?: CompanionChoice;
	releases?: OptionReleases;
}

/** Match an owned base option to its alternatives by the grants they share.
 * The option ids and names belong to the feature author. */
export default function companionOptions(stored: unknown, sources: readonly string[]) {
	const held = new Set(sources.map(toSnapshotId));
	const options: CompanionOption[] = [];
	if (Array.isArray(stored)) {
		for (const option of stored) {
			if (!option?.id || !Array.isArray(option.rules)) continue;
			const grants = new Set<string>();
			for (const rule of option.rules) {
				if (
					rule?.type === 'grantItem' &&
					!rule.disabled &&
					typeof rule.uuid === 'string' &&
					rule.uuid
				)
					grants.add(rule.uuid);
			}
			if (!grants.size) continue;
			options.push({
				id: option.id,
				label: option.label || option.id,
				grants: [...grants],
				companion: option.companion ?? undefined,
				releases: option.releases?.group && option.releases.count > 0 ? option.releases : undefined,
			});
		}
	}
	const choices = options.filter((option) => !option.releases);
	const has = (uuid: string) => held.has(toSnapshotId(uuid));
	const base = choices.find((choice) => choice.grants.every(has));
	// Sheets built before individual exchanges stored a second option per size.
	if (base && !base.companion) {
		const legacy = options.find(
			(option) => option.releases && base.grants.every((uuid) => option.grants.includes(uuid)),
		);
		if (legacy?.releases)
			base.companion = {
				...legacy.releases,
				image: '',
				creatureLabel: '',
				creatures: [],
				abilities: legacy.grants.filter((uuid) => !base.grants.includes(uuid)),
			};
	}
	return { choices, base };
}

/** Compendium variants often repeat the size printed on the companion row. */
export function companionAbilityName(name: string, companionLabel: string): string {
	const [prefix, ...parts] = name.split(' - ');
	if (!parts.length || !companionLabel.toLowerCase().startsWith(`${prefix.toLowerCase()} `))
		return name;
	return parts.join(' - ');
}
