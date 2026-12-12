import type { NimbleCharacter } from '#documents/actor/character.js';
import { readPartyInventory } from '#documents/actor/partyInventoryHolder.js';
import { shownItemName } from '#utils/documents/shownItemName.js';
import localize from '#utils/localize.ts';
import { requestItemTransfer, transferRefusal } from '#utils/partyInventory/requestItemTransfer.ts';
import { quantityOf } from '../../../models/item/objectQuantity.ts';
import { bindQuantityAmountSlider, quantityAmountDialog } from './amountDialog.ts';
import type { HeroIntent } from './heroIntent.ts';

type TransferIntent = Extract<HeroIntent, { kind: 'transferObject' }>;

function isContainer(system: Record<string, unknown>): boolean {
	const container = system.container as { enabled?: boolean } | undefined;
	return container?.enabled === true;
}

function heldOf(
	actor: NimbleCharacter,
	intent: TransferIntent,
): { name: string; system: Record<string, unknown> } | null {
	if (intent.source === 'actor') {
		const item = actor.items.get(intent.itemId);
		if (!item || item.type !== 'object') return null;
		return {
			name: game.user?.isGM ? item.name : shownItemName(item),
			system: item.system as unknown as Record<string, unknown>,
		};
	}
	const stored = readPartyInventory().items.find((item) => item._id === intent.itemId);
	if (!stored) return null;
	const name = typeof stored.name === 'string' ? stored.name : '';
	return {
		name: game.user?.isGM ? name : shownItemName({ name, type: 'object', system: stored.system }),
		system: stored.system ?? {},
	};
}

async function askQuantity(
	name: string,
	have: number,
	equippedNote: string | null,
): Promise<number | null> {
	const question = localize('NIMBLE.actorSheet.hero.inventory.howMany', {
		name: foundry.utils.escapeHTML(name),
	});
	const note = equippedNote ? `<p>${equippedNote}</p>` : '';
	const chosen = (await foundry.applications.api.DialogV2.wait({
		window: {
			title: equippedNote
				? localize('NIMBLE.actorSheet.hero.inventory.unequipToGiveTitle', { name })
				: localize('NIMBLE.actorSheet.hero.inventory.howManyTitle'),
		},
		content: `${note}${quantityAmountDialog(question, have)}`,
		buttons: [
			{
				action: 'move',
				label: localize('NIMBLE.actorSheet.hero.inventory.howManyConfirm'),
				default: true,
				callback: (_event: Event, button: HTMLButtonElement) => {
					const field = button.form?.elements.namedItem('quantity') as { value?: string } | null;
					return Number(field?.value);
				},
			},
		],
		render: (_event: Event, dialog: { element: ParentNode }) => {
			bindQuantityAmountSlider(dialog.element, have);
		},
		rejectClose: false,
		modal: true,
	} as never)) as unknown;
	const quantity = Math.floor(Number(chosen));
	if (!Number.isFinite(quantity) || quantity < 1 || quantity > have) return null;
	return quantity;
}

function actorName(actorId: string): string {
	const actors = game.actors as
		| { get?: (id: string) => { name?: string | null } | null }
		| undefined;
	const name = actors?.get?.(actorId)?.name;
	return typeof name === 'string' ? name : '';
}

function destinationPhrase(
	actor: NimbleCharacter,
	destination: TransferIntent['destination'],
): string {
	if (destination.kind === 'party') return localize('NIMBLE.actorSheet.hero.inventory.partyName');
	const name =
		actorName(destination.actorId) ||
		(destination.actorId === actor.id ? actor.name : '') ||
		destination.actorId;
	return localize('NIMBLE.actorSheet.hero.inventory.namedInventory', {
		name: foundry.utils.escapeHTML(name),
	});
}

async function confirmText(title: string, body: string): Promise<boolean> {
	return Boolean(
		await foundry.applications.api.DialogV2.confirm({
			window: { title },
			content: `<p>${body}</p>`,
			rejectClose: false,
			modal: true,
		}),
	);
}

/** One confirmation. A stack counts in that dialog. An equipped object says it will be unequipped there too. */
export async function transferObject(
	actor: NimbleCharacter,
	intent: TransferIntent,
): Promise<void> {
	const held = heldOf(actor, intent);
	if (!held) return;
	const have = quantityOf(held.system.quantity);
	const container = isContainer(held.system);
	if (have < 1) return;
	const refusal = transferRefusal(intent);
	if (refusal) {
		ui.notifications?.warn(localize(`NIMBLE.actorSheet.hero.inventory.${refusal}`));
		return;
	}
	const equipped = held.system.equipped === true;
	const destination = destinationPhrase(actor, intent.destination);
	const equippedNote = equipped
		? localize('NIMBLE.actorSheet.hero.inventory.unequipToGive', {
				name: foundry.utils.escapeHTML(held.name),
				destination,
			})
		: null;
	let quantity: number | null = have;
	if (!container && have > 1) {
		quantity = await askQuantity(held.name, have, equippedNote);
	} else if (equippedNote) {
		const accepted = await confirmText(
			localize('NIMBLE.actorSheet.hero.inventory.unequipToGiveTitle', { name: held.name }),
			equippedNote,
		);
		quantity = accepted ? have : null;
	} else {
		const accepted = await confirmText(
			localize('NIMBLE.actorSheet.hero.inventory.moveConfirmTitle', { name: held.name }),
			localize('NIMBLE.actorSheet.hero.inventory.moveConfirm', {
				name: foundry.utils.escapeHTML(held.name),
				destination,
			}),
		);
		quantity = accepted ? have : null;
	}
	if (quantity === null) return;
	await requestItemTransfer({
		source: intent.source,
		sourceActorId: intent.sourceActorId,
		itemId: intent.itemId,
		quantity,
		destination: intent.destination,
	});
}
