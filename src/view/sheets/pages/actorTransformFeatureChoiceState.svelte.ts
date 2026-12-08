import localize from '#utils/localize.js';
import {
	ACTOR_TRANSFORM_FEATURE_SOURCES,
	type ActorTransformFeatureChoice,
	type ActorTransformFeatureSource,
	type ActorTransformItemRef,
	type ItemActorTransformation,
	noFeaturesToChoose,
} from '../../../models/activeEffect/nimbleEffectChoices.js';

const TEXT = 'NIMBLE.transformation.featuresToChoose';

interface DroppedItem {
	uuid: string;
	name: string;
	img?: string | null;
}

interface ChoiceTab {
	transformation: () => ItemActorTransformation | null;
	set: (part: string, value: unknown) => Promise<unknown> | undefined;
	dropped: <T>(event: DragEvent, type: 'Item') => Promise<T | null | undefined>;
}

/**
 * The Features to choose part of the Form tab: None, a feature group of the actor, or a list of items,
 * and how many. Each change saves at once. An effect from before this part gets the whole part.
 */
export function createActorTransformFeatureChoiceState({
	transformation,
	set,
	dropped,
}: ChoiceTab) {
	const stored = () => transformation()?.features;
	const features = (): ActorTransformFeatureChoice =>
		$state.snapshot(stored() ?? noFeaturesToChoose()) as ActorTransformFeatureChoice;

	function save(field: keyof ActorTransformFeatureChoice, value: unknown) {
		if (stored()) return set(`features.${field}`, value);
		return set('features', { ...features(), [field]: value });
	}

	async function dropOnList(event: DragEvent): Promise<void> {
		const item = await dropped<DroppedItem>(event, 'Item');
		if (!item) return;
		const items = features().items;
		if (items.some(({ uuid }) => uuid === item.uuid)) return;
		const ref: ActorTransformItemRef = { uuid: item.uuid, name: item.name, img: item.img ?? null };
		await save('items', [...items, ref]);
	}

	return {
		help: localize(`${TEXT}.help`),
		get value(): ActorTransformFeatureSource {
			return stored()?.from ?? 'none';
		},
		options: ACTOR_TRANSFORM_FEATURE_SOURCES.map((value) => ({
			value,
			label: localize(`${TEXT}.sources.${value}`),
		})),
		get hint() {
			return localize(`${TEXT}.sourceHints.${this.value}`);
		},
		get group() {
			return stored()?.group ?? '';
		},
		get count() {
			return stored()?.count ?? noFeaturesToChoose().count;
		},
		/** The rows of the list, as the item list shows them. */
		get list() {
			return (stored()?.items ?? []).map(({ uuid, name, img }) => ({
				key: uuid,
				name,
				img: img ?? undefined,
			}));
		},
		choose(from: ActorTransformFeatureSource) {
			void save('from', from);
		},
		setGroup(group: string) {
			void save('group', group.trim());
		},
		/** A whole number, 0 or more. */
		setCount(count: number) {
			if (Number.isFinite(count)) void save('count', Math.max(0, Math.floor(count)));
		},
		dropOnList,
		remove(uuid: string) {
			void save(
				'items',
				features().items.filter((each) => each.uuid !== uuid),
			);
		},
	};
}
