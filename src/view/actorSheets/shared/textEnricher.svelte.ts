type RollData = Record<string, unknown>;
type FoundryDocument = foundry.abstract.Document.Any;

interface EnrichSource {
	isOwner: boolean;
	getRollData(): RollData;
}

export interface EnrichActor extends EnrichSource {
	items: { get(id: string): FoundryDocument | undefined };
}

/**
 * The text as Foundry enriches it: inline rolls, links, secrets for an owner. Formulas use the
 * roll data of the actor; links resolve against `relativeTo`, the actor if not given.
 */
export function enrichText(
	raw: string,
	actor: EnrichSource,
	relativeTo?: FoundryDocument,
): Promise<string> {
	return foundry.applications.ux.TextEditor.implementation.enrichHTML(raw, {
		secrets: actor.isOwner,
		rollData: actor.getRollData(),
		relativeTo: relativeTo ?? (actor as unknown as FoundryDocument),
	});
}

/** The enriched notes of the actor. Only the newest change sets the html. */
export function createNotesEnricher(actor: EnrichActor) {
	let html = $state('');
	let latest: string | null = null;

	return {
		get html() {
			return html;
		},
		want(raw: string): void {
			latest = raw;
			void enrichText(raw, actor).then((enriched) => {
				if (latest === raw) html = enriched;
			});
		},
	};
}

/**
 * The enriched descriptions of the item rows that show their text. Enrichment is async, so a
 * row shows its plain text until its entry comes; a changed description drops the old entry.
 */
export function createDescriptionEnricher(actor: EnrichActor) {
	let enriched: Record<string, string> = $state({});
	/** by item id, the raw description that `enriched` holds or waits for */
	const sources = new Map<string, string>();

	return {
		get enriched() {
			return enriched;
		},
		/** item id and raw description of each row that shows its text */
		want(wanted: (readonly [string, string])[]): void {
			for (const [id, raw] of wanted) {
				if (sources.get(id) === raw) continue;
				sources.set(id, raw);
				if (id in enriched) {
					const { [id]: _stale, ...rest } = enriched;
					enriched = rest;
				}
				void enrichText(raw, actor, actor.items.get(id)).then((html) => {
					if (sources.get(id) !== raw) return;
					enriched = { ...enriched, [id]: html };
				});
			}
		},
	};
}
