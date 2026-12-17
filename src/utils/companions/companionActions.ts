import { SYSTEM_ID } from '#system';
import localize from '#utils/localize.js';
import { grantCompanionControl, revokeCompanionControl } from './applyCompanionControl.js';
import {
	COMPANION_LINKS_FLAG,
	companionLinksOf,
	withCompanionLink,
	withoutCompanionLink,
} from './companionLinks.js';

interface LinkingActor {
	id?: string | null;
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
}

interface PlaceableActor {
	id?: string | null;
	uuid?: string;
	sheet?: { render(force: boolean): unknown } | null;
	getTokenDocument?(data?: Record<string, unknown>): Promise<{ toObject(): object }>;
}

/** Where a newly placed companion lands: the middle of what the user is looking at, snapped. */
function dropPoint(): { x: number; y: number } {
	const view = canvas?.stage?.pivot;
	const point = { x: view?.x ?? 0, y: view?.y ?? 0 };
	const grid = canvas?.grid;
	if (!grid || grid.isGridless) return point;
	return grid.getSnappedPoint(point, { mode: CONST.GRID_SNAPPING_MODES.CENTER });
}

interface NamedActor {
	id?: string | null;
	uuid?: string;
	name?: string | null;
}

function worldActors(): NamedActor[] {
	const collection = game.actors as { contents?: NamedActor[] } | undefined;
	return collection?.contents ?? [];
}

/** Asks which world actor to link, then links it. */
export async function chooseCompanion(actor: LinkingActor): Promise<void> {
	const heroId = actor.id ?? '';
	const choices = worldActors().filter((candidate) => candidate.uuid && candidate.id !== heroId);
	if (!choices.length) {
		ui.notifications?.warn(localize('NIMBLE.actorSheet.hero.companions.noneToLink'));
		return;
	}

	const options = choices
		.map((candidate) => {
			const uuid = foundry.utils.escapeHTML(candidate.uuid ?? '');
			const name = foundry.utils.escapeHTML(candidate.name || candidate.uuid || '');
			return `<option value="${uuid}">${name}</option>`;
		})
		.join('');
	const chosen = (await foundry.applications.api.DialogV2.wait({
		window: { title: localize('NIMBLE.actorSheet.hero.companions.link') },
		content: `<select name="companion">${options}</select>`,
		buttons: [
			{
				action: 'link',
				label: localize('NIMBLE.actorSheet.hero.companions.link'),
				default: true,
				callback: (_event: Event, button: HTMLButtonElement) => {
					const field = button.form?.elements.namedItem('companion') as { value?: string } | null;
					return field?.value ?? '';
				},
			},
		],
		rejectClose: false,
		modal: true,
	} as never)) as unknown;
	if (typeof chosen !== 'string' || !chosen) return;
	await linkCompanion(actor, chosen);
}

export async function linkCompanion(actor: LinkingActor, uuid: string): Promise<void> {
	const links = companionLinksOf(actor);
	if (links.includes(uuid)) return;
	await actor.setFlag?.(SYSTEM_ID, COMPANION_LINKS_FLAG, withCompanionLink(links, uuid));
	await grantCompanionControl(uuid, actor.id ?? '');
}

export async function unlinkCompanion(actor: LinkingActor, uuid: string): Promise<void> {
	const links = companionLinksOf(actor);
	if (!links.includes(uuid)) return;
	// Only the link and the control this system gave go. The world actor is left as it was.
	await actor.setFlag?.(SYSTEM_ID, COMPANION_LINKS_FLAG, withoutCompanionLink(links, uuid));
	await revokeCompanionControl(uuid);
}

/** A fresh companion actor, linked to the hero that made it. */
export async function createCompanion(actor: LinkingActor): Promise<void> {
	const created = (await Actor.create({
		name: localize('NIMBLE.actorSheet.hero.companions.newCompanion'),
		type: 'companion',
	} as Actor.CreateData)) as PlaceableActor | undefined;
	if (!created?.uuid) return;
	await linkCompanion(actor, created.uuid);
}

export async function openCompanion(uuid: string): Promise<void> {
	const companion = (await fromUuid(uuid)) as PlaceableActor | null;
	companion?.sheet?.render(true);
}

/** Puts the companion's token on the scene the user is looking at. */
export async function placeCompanion(uuid: string): Promise<void> {
	const scene = canvas?.scene;
	const companion = (await fromUuid(uuid)) as PlaceableActor | null;
	if (!scene || !companion?.getTokenDocument) return;

	const token = await companion.getTokenDocument(dropPoint());
	await scene.createEmbeddedDocuments('Token', [token.toObject()]);
}

/** Takes every token of this companion off the scene the user is looking at. */
export async function removeCompanionToken(uuid: string): Promise<void> {
	const scene = canvas?.scene;
	const companion = (await fromUuid(uuid)) as PlaceableActor | null;
	if (!scene || !companion?.id) return;

	const ids = scene.tokens
		.filter((token: { actorId?: string | null }) => token.actorId === companion.id)
		.map((token: { id?: string | null }) => token.id)
		.filter((id: string | null | undefined): id is string => typeof id === 'string');
	if (!ids.length) return;

	await scene.deleteEmbeddedDocuments('Token', ids);
}
