import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Json, readItem } from '../../../tests/fixtures/packContent.js';
import { Migration121BrokenIcons } from '../migrations/Migration121BrokenIcons.js';

const SNAKE_TAIL = 'icons/creatures/reptiles/snake-tail-green.webp';
const PURPLE_AURA = 'icons/magic/control/silhouette-aura-energy-purple.webp';
const ILLUSION = 'icons/magic/defensive/illusion-evasion-echo-purple.webp';

const migration = new Migration121BrokenIcons();

async function migratedIcon(name: string, img: string | null) {
	const item = { name, img };
	await migration.updateItem(item);
	return item.img;
}

describe('Migration121BrokenIcons', () => {
	it('replaces a broken icon, and keeps an icon that the GM chose', async () => {
		expect(await migratedIcon('Coiling Strike.', SNAKE_TAIL)).toBe(
			'icons/creatures/reptiles/serpent-horned-green.webp',
		);
		expect(await migratedIcon('Coiling Strike.', 'my-icons/tail.webp')).toBe('my-icons/tail.webp');
		expect(await migratedIcon('Coiling Strike.', null)).toBeNull();
	});

	it("gives Snakeman's Spit its own icon", async () => {
		expect(await migratedIcon('Spit.', SNAKE_TAIL)).toBe(
			'icons/magic/acid/projectile-smoke-glowing.webp',
		);
		expect(await migratedIcon('Spit.', 'my-icons/spit.webp')).toBe('my-icons/spit.webp');
	});

	it('replaces the icon of an effect, on an item and on an actor', async () => {
		const item = { name: 'Illusory Aura.', img: PURPLE_AURA, effects: [{ img: PURPLE_AURA }] };
		const effect = { img: PURPLE_AURA };

		await migration.updateItem(item);
		await migration.updateEffect(effect);

		expect(item).toMatchObject({ img: ILLUSION, effects: [{ img: ILLUSION }] });
		expect(effect.img).toBe(ILLUSION);
	});

	it('has nothing left to replace in the packs', async () => {
		const files = readdirSync('packs', { recursive: true, encoding: 'utf-8' }).filter(
			(file) => file.endsWith('.json') && file !== 'ids.json',
		);
		const replaced: string[] = [];
		for (const file of files) {
			const document = readItem(`packs/${file}`);
			for (const source of [document, ...((document.items ?? []) as Json[])]) {
				const before = JSON.stringify(source);
				await migration.updateItem(source);
				if (JSON.stringify(source) !== before) replaced.push(`${file}: ${source.name}`);
			}
		}

		expect(files.length).toBeGreaterThan(0);
		expect(replaced).toEqual([]);
	});
});
