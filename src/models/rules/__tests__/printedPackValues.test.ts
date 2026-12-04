import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readActor, readItem } from '../../../../tests/fixtures/packContent.js';

describe('Phoenix Helm (GMguide:635)', () => {
	it('returns you with all but 1 Wound', () => {
		const helm = readItem('packs/magicItems/core/coreRules/phoenix-helm.json');
		const text = helm.system.description.public as string;

		expect(text).toContain('you return with 0 HP and all but 1 Wound.');
		expect(text).not.toContain('all but 1 round');
	});

	it('has no Form, so it does not become a Transformation', () => {
		const helm = readItem('packs/magicItems/core/coreRules/phoenix-helm.json');

		expect(JSON.stringify(helm)).not.toMatch(/"form"\s*:\s*\{/);
	});
});

describe('Dragonform (Core:1468)', () => {
	it('has an activation duration of 10 minutes', () => {
		const spell = readItem('packs/spells/core/fire/dragonform.json');

		expect(spell.system.activation.duration).toMatchObject({ quantity: 10, type: 'minute' });
	});

	it('has no Form, so it does not become a Transformation', () => {
		const spell = readItem('packs/spells/core/fire/dragonform.json');

		expect(JSON.stringify(spell)).not.toMatch(/"form"\s*:\s*\{/);
	});
});

describe('Rat Swarm (GMguide:979)', () => {
	it('is Medium, as no size is printed', () => {
		const swarm = readActor('packs/monsters/core/underground/rat-swarm.json');

		expect(swarm.system.attributes.sizeCategory).toBe('medium');
	});
});

/** The speeds the GM guide prints, by monster file. Every other monster keeps the default (GMguide:979). */
const PRINTED_SPEEDS: Record<string, Partial<Record<'walk' | 'fly' | 'burrow', number>>> = {
	'hill-and-field/worg': { walk: 10 }, // GMguide:1640 "28 10"
	'goblins/goblin-ratrider': { walk: 10 }, // GMguide:1464 "30 10"
	'hill-and-field/hill-giant': { walk: 8 }, // GMguide:1649 "140 8"
	'hill-and-field/bulette': { walk: 8 }, // GMguide:1672 "8": the extracted text lost the rest of the header
	'hill-and-field/troll': { walk: 8 }, // GMguide:1676 "M 100 8"
	'hill-and-field/blue-drake': { fly: 12 }, // GMguide:1689 "34 Fly 12"
	'hill-and-field/griffon': { fly: 12 }, // GMguide:1697 "50 Fly 12"
	'hill-and-field/roc': { fly: 20 }, // GMguide:1707 "M 195 Fly 20"
	'undead/specter': { fly: 6 }, // GMguide:1743 "30 Fly", no number: your Speed
	'undead/wraith': { fly: 6 }, // GMguide:1759 "94 Fly", no number: your Speed
	'underground/cloaker': { fly: 10 }, // GMguide:1956 "110 Fly 10"
	'underground/great-worm': { burrow: 8 }, // GMguide:2008 "H 140 Burrow 8"
};

const DEFAULT_SPEEDS = { walk: 6, fly: 0, burrow: 0, climb: 0, swim: 0 };

describe('monster speeds (GMguide, defaults at 979)', () => {
	const files = readdirSync('packs/monsters/core', { recursive: true })
		.map((file) => String(file).replaceAll('\\', '/'))
		.filter((file) => file.endsWith('.json'));

	it('has the printed speeds, with their types', () => {
		for (const [file, printed] of Object.entries(PRINTED_SPEEDS)) {
			const monster = readActor(`packs/monsters/core/${file}.json`);

			expect(monster.system.attributes.movement, file).toEqual({ ...DEFAULT_SPEEDS, ...printed });
		}
	});

	it('keeps Speed 6 for every monster with no printed speed, Bandit Mage too', () => {
		const unprinted = files.filter((file) => !(file.replace(/\.json$/, '') in PRINTED_SPEEDS));
		expect(unprinted).toContain('bandits/bandit-mage.json');

		for (const file of unprinted) {
			const movement = readActor(`packs/monsters/core/${file}`).system.attributes.movement;

			expect(movement ?? DEFAULT_SPEEDS, file).toEqual(DEFAULT_SPEEDS);
		}
	});
});
