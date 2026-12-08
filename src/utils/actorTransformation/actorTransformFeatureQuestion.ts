import type {
	ActorTransformFeatureOption,
	ActorTransformFeatureQuestion,
} from '#types/actorTransformation.d.ts';
import type {
	ActorTransformFeatureChoice,
	ActorTransformItemRef,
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

/** What the player chooses from: its heading, its items, and the group that rules can name. */
interface Offer {
	heading: string;
	items: FeatureItem[];
	group: string;
}

const textOf = (description: unknown) =>
	typeof description === 'string' ? stripHtml(description).replace(/\s+/g, ' ').trim() : '';

const optionOf = ({ uuid, name, img, system }: FeatureItem): ActorTransformFeatureOption => ({
	uuid,
	name,
	img: img ?? null,
	text: textOf(system?.description),
});

async function listItem({ uuid }: ActorTransformItemRef): Promise<FeatureItem | null> {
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

/** The features of the group that the user has. */
function groupOffer(user: FeatureUser, group: string): Offer | null {
	if (!group) return null;
	const items = [...user.items].filter(
		(item): item is FeatureItem => (item as FeatureItem).system?.group?.trim() === group,
	);
	return { heading: headingOf(group), items, group };
}

/** The items of the list that can be found. */
async function listOffer(refs: readonly ActorTransformItemRef[]): Promise<Offer> {
	const items = (await Promise.all(refs.map(listItem))).filter((item) => !!item);
	return { heading: localize('NIMBLE.transformation.featuresToChoose.heading'), items, group: '' };
}

/**
 * The features that the player can choose for a Form, read when the window opens: the features of
 * its group that the user has, or the items of its list that can be found. The number adds each
 * More Features to Choose of the user. Null when there is nothing to choose.
 */
export async function actorTransformFeatureQuestion(
	user: FeatureUser | null | undefined,
	choice: ActorTransformFeatureChoice | null | undefined,
	{ onUser, identifier }: Asked,
): Promise<ActorTransformFeatureQuestion | null> {
	if (!user || !choice) return null;
	let offer: Offer | null = null;
	if (choice.from === 'group' && onUser) offer = groupOffer(user, choice.group.trim());
	else if (choice.from === 'list') offer = await listOffer(choice.items);
	if (!offer?.items.length) return null;
	const { group } = offer;
	const added = rulesOfType(user, 'moreFeaturesToChoose').reduce(
		(sum, rule) => sum + rule.addedTo({ identifier, group }),
		0,
	);
	const max = Math.max(0, choice.count + added);
	if (!max) return null;
	return { heading: offer.heading, max, options: offer.items.map(optionOf) };
}
