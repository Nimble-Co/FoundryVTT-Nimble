import localize from '#utils/localize.js';

const PLAIN_SIZES = ['small', 'medium', 'large'] as const;
const SIZE_IDS = new Set<string>([...PLAIN_SIZES, 'small-swap', 'medium-swap', 'large-swap']);

interface GrantRule {
	type?: string;
	uuid?: string;
}

interface SizeOption {
	id?: string;
	label?: string;
	rules?: GrantRule[];
}

interface HeldItem {
	_stats?: { compendiumSource?: string | null };
}

interface BeastFeature {
	system?: { levelUpOptions?: unknown };
}

interface BeastActor {
	items: { get?(id: string): BeastFeature | undefined; contents?: HeldItem[] };
	createEmbeddedDocuments(
		type: 'Item',
		data: object[],
		options?: { renderSheet?: boolean },
	): Promise<unknown>;
}

interface Copyable {
	toObject(): { _id?: string; _stats?: Record<string, unknown> };
}

function optionsOf(item: { system?: { levelUpOptions?: unknown } } | undefined): SizeOption[] {
	const stored = item?.system?.levelUpOptions;
	if (!Array.isArray(stored)) return [];
	return stored.filter((option): option is SizeOption => !!option && typeof option === 'object');
}

function grantUuids(option: SizeOption): string[] {
	return (option.rules ?? [])
		.filter((rule) => rule.type === 'grantItem' && typeof rule.uuid === 'string' && rule.uuid)
		.map((rule) => rule.uuid as string);
}

function heldSources(actor: BeastActor): Set<string> {
	const sources = new Set<string>();
	for (const item of actor.items.contents ?? []) {
		const source = item._stats?.compendiumSource;
		if (typeof source === 'string' && source) sources.add(source);
	}
	return sources;
}

/**
 * Grants the Small, Medium, or Large companion the hunter picks.
 *
 * The tab offers the three sizes that do not replace Thrill of the Hunt. A size already on the
 * sheet, including one taken with that replacement at level-up, is left as it is.
 */
export default async function chooseBeastSize(actor: BeastActor, itemId: string): Promise<void> {
	const feature = actor.items.get?.(itemId);
	const options = optionsOf(feature);
	const held = heldSources(actor);
	const sizeOptions = options.filter((option) => SIZE_IDS.has(option.id ?? ''));
	if (sizeOptions.some((option) => grantUuids(option).some((uuid) => held.has(uuid)))) return;

	const choices = options.filter((option) =>
		(PLAIN_SIZES as readonly string[]).includes(option.id ?? ''),
	);
	if (!choices.length) return;

	const markup = choices
		.map((option) => {
			const id = foundry.utils.escapeHTML(option.id ?? '');
			const label = foundry.utils.escapeHTML(option.label || option.id || '');
			return `<option value="${id}">${label}</option>`;
		})
		.join('');
	const chosen = (await foundry.applications.api.DialogV2.wait({
		window: { title: localize('NIMBLE.actorSheet.hero.companions.chooseSize') },
		content: `<select name="size">${markup}</select>`,
		buttons: [
			{
				action: 'choose',
				label: localize('NIMBLE.actorSheet.hero.companions.chooseSize'),
				default: true,
				callback: (_event: Event, button: HTMLButtonElement) => {
					const field = button.form?.elements.namedItem('size') as { value?: string } | null;
					return field?.value ?? '';
				},
			},
		],
		rejectClose: false,
		modal: true,
	} as never)) as unknown;
	if (typeof chosen !== 'string' || !chosen) return;

	const option = choices.find((entry) => entry.id === chosen);
	if (!option) return;

	const sources: object[] = [];
	for (const uuid of grantUuids(option)) {
		const granted = (await fromUuid(uuid)) as Copyable | null;
		if (!granted?.toObject) {
			ui.notifications?.error(localize('NIMBLE.optionSwap.grantFailed'));
			return;
		}
		const source = granted.toObject();
		delete source._id;
		source._stats = { ...source._stats, compendiumSource: uuid };
		sources.push(source);
	}
	if (sources.length) {
		await actor.createEmbeddedDocuments('Item', sources, { renderSheet: false });
	}
}
