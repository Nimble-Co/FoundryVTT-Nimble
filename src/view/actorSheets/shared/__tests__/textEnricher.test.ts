import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	createDescriptionEnricher,
	createNotesEnricher,
	type EnrichActor,
} from '../textEnricher.svelte.ts';

const enrichHTML = foundry.applications.ux.TextEditor.implementation
	.enrichHTML as unknown as ReturnType<typeof vi.fn>;

const actor: EnrichActor = {
	isOwner: true,
	getRollData: () => ({}),
	items: { get: () => undefined },
};

afterEach(() => {
	enrichHTML.mockImplementation((html: string) => Promise.resolve(html));
});

describe('createNotesEnricher', () => {
	it('keeps the text of the newest change when an older enrichment ends last', async () => {
		const pending = new Map<string, (html: string) => void>();
		enrichHTML.mockImplementation(
			(raw: string) => new Promise<string>((resolve) => pending.set(raw, resolve)),
		);
		const notes = createNotesEnricher(actor);

		notes.want('old');
		notes.want('new');
		pending.get('new')?.('<p>new</p>');
		pending.get('old')?.('<p>old</p>');
		await vi.waitFor(() => expect(notes.html).toBe('<p>new</p>'));
		await Promise.resolve();

		expect(notes.html).toBe('<p>new</p>');
	});
});

describe('createDescriptionEnricher', () => {
	it('drops the html of a row whose text becomes empty', async () => {
		const descriptions = createDescriptionEnricher(actor);

		descriptions.want([['sword', '<p>A sword of fire.</p>']]);
		await vi.waitFor(() => expect(descriptions.enriched.sword).toBe('<p>A sword of fire.</p>'));
		descriptions.want([['sword', '']]);
		await vi.waitFor(() => expect(descriptions.enriched.sword).toBe(''));
	});

	it('resolves an @ formula in an item row against the roll data of its actor', async () => {
		enrichHTML.mockImplementation((raw: string, options: { rollData?: Record<string, unknown> }) =>
			Promise.resolve(
				raw.replace(/\[\[@(\w+)\]\]/g, (_, key: string) => String(options.rollData?.[key] ?? 0)),
			),
		);
		const rage = {
			getRollData: () => ({ description: '' }),
		} as unknown as foundry.abstract.Document.Any;
		const hero: EnrichActor = {
			isOwner: true,
			getRollData: () => ({ key: 3 }),
			items: { get: (id) => (id === 'rage' ? rage : undefined) },
		};
		const descriptions = createDescriptionEnricher(hero);

		descriptions.want([['rage', 'A maximum of [[@key]] Fury Dice.']]);

		await vi.waitFor(() => expect(descriptions.enriched.rage).toBe('A maximum of 3 Fury Dice.'));
		expect(enrichHTML).toHaveBeenCalledWith(
			'A maximum of [[@key]] Fury Dice.',
			expect.objectContaining({ relativeTo: rage }),
		);
	});
});
