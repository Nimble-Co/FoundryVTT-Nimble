import type { NimbleActiveEffect } from '../../src/documents/activeEffect/activeEffect';
import type { ActorTransformPreset } from '#types/components/ActorTransformDialog.d.ts';

export interface EffectSheetProps {
	effect: NimbleActiveEffect;
	sheet: foundry.applications.api.DocumentSheetV2.Any;
}

/** The props of each tab of the effect window. */
export interface EffectTabProps {
	effect: NimbleActiveEffect;
}

export interface EffectActorTransformTabProps extends EffectTabProps {
	/** False for a user who cannot change the effect, or an effect in a locked compendium. */
	editable: boolean;
}

/** One item in a list of the Form tab. `key` names it to the remove button. */
export interface DroppedListItem<Key extends string | number> {
	key: Key;
	name: string;
	img?: string | null;
	/** A second line under the name, such as the level and size of a creature. */
	info?: string;
}

/** A list of the Form tab that items are dropped on: Always keep, Never keep or More abilities. */
export interface DroppedItemListProps<Key extends string | number> {
	label: string;
	items: DroppedListItem<Key>[];
	/** The Font Awesome classes of an icon in the drop zone. */
	zoneIcon?: string;
	/** The text of the drop zone. The default is "Drag items here". */
	zoneText?: string;
	onremove(key: Key): void;
	ondrop(event: DragEvent): void;
}

/** The chosen preset of the Form tab under Advanced, with a menu to change it. */
export interface ActorTransformPresetMenuProps {
	/** The name of the chosen preset. */
	name: string;
	/** The presets in the menu. */
	presets: ActorTransformPreset[];
	onchoose(id: string): void;
}

/** One core change of an effect, as `system.changes` keeps it. */
export interface EffectChange {
	key: string;
	type: string;
	value: unknown;
	phase: string;
	priority: number | null;
}
