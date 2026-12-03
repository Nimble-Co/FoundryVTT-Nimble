import type { FormFeatureOption, FormFeatureQuestion } from '#types/transformation.d.ts';
import type {
	FormCreatureRef,
	FormFeatureChoice,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { rulesOfType } from '../actor/actorRules.js';
import localize from '../localize.js';
import { stripHtml } from '../stripHtml.js';

interface FeatureItem {
	uuid: string;
	name: string;
	img?: string | null;
	system?: { group?: string; description?: unknown } | null;
}

interface FeatureUser {
	items: Iterable<unknown>;
	rules?: unknown;
}

interface Asked {
	/** The Form goes on the user. A feature group asks only then, because each creature has its own features. */
	onUser: boolean;
	/** The identifier of the item that gives the Form. */
	identifier: string;
}

const textOf = (description: unknown) =>
	typeof description === 'string' ? stripHtml(description).replace(/\s+/g, ' ').trim() : '';

const optionOf = ({ uuid, name, img, system }: FeatureItem): FormFeatureOption => ({
	uuid,
	name,
	img: img ?? null,
	text: textOf(system?.description),
});

async function listItem({ uuid }: FormCreatureRef): Promise<FeatureItem | null> {
	try {
		return ((await fromUuid(uuid as never)) as FeatureItem | null) ?? null;
	} catch {
		return null;
	}
}

function headingOf(group: string): string {
	const key = (CONFIG.NIMBLE as { featureGroupHeadings?: Record<string, string> } | undefined)
		?.featureGroupHeadings?.[group];
	return key ? localize(key) : group;
}

/**
 * The features that the player can choose for a Form, read when the window opens: the features of
 * its group that the user has, or the items of its list that can be found. The number adds each
 * More Features to Choose of the user. Null when there is nothing to choose.
 */
export async function formFeatureQuestion(
	user: FeatureUser | null | undefined,
	choice: FormFeatureChoice | null | undefined,
	{ onUser, identifier }: Asked,
): Promise<FormFeatureQuestion | null> {
	if (!user || !choice || choice.from === 'none') return null;
	const group = choice.from === 'group' ? choice.group.trim() : '';
	if (choice.from === 'group' && (!group || !onUser)) return null;
	const items =
		choice.from === 'group'
			? [...user.items].filter(
					(item): item is FeatureItem => (item as FeatureItem).system?.group?.trim() === group,
				)
			: (await Promise.all(choice.items.map(listItem))).filter((item) => !!item);
	const added = rulesOfType(user, 'moreFeaturesToChoose').reduce(
		(sum, rule) => sum + rule.addedTo({ identifier, group }),
		0,
	);
	const max = Math.max(0, choice.count + added);
	if (!items.length || !max) return null;
	return {
		heading:
			choice.from === 'group'
				? headingOf(group)
				: localize('NIMBLE.transformation.featuresToChoose.heading'),
		max,
		options: items.map(optionOf),
	};
}
