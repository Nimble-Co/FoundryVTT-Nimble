import { describe, expect, it } from 'vitest';
import { readActor, readItem } from '../../../../tests/fixtures/packContent.js';

/** Pack values checked against the rulebook text, with the line each one comes from. */

describe('Phoenix Helm (GMguide:635)', () => {
	it('returns you with all but 1 Wound', () => {
		const helm = readItem('packs/magicItems/core/coreRules/phoenix-helm.json');
		const text = helm.system.description.public as string;

		expect(text).toContain('you return with 0 HP and all but 1 Wound.');
		expect(text).not.toContain('all but 1 round');
	});
});

describe('Dragonform (Core:1468)', () => {
	it('has an activation duration of 10 minutes', () => {
		const spell = readItem('packs/spells/core/fire/dragonform.json');

		expect(spell.system.activation.duration).toMatchObject({ quantity: 10, type: 'minute' });
	});

	it('does not become a Transformation', () => {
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
