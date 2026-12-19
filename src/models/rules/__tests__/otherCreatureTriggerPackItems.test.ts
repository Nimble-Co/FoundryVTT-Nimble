import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const packItem = (path: string) => JSON.parse(readFileSync(resolve(path), 'utf8'));

describe('Opportunistic Snark pack item', () => {
	const item = packItem(
		'packs/classFeatures/core/songweaver/songweaver-subclasses/herald-of-snark/opportunistic-snark.json',
	);

	it('offers Vicious Mockery as a reaction when an enemy within 12 spaces misses', () => {
		expect(item.system.rules).toEqual([
			expect.objectContaining({
				type: 'useItemFree',
				disabled: false,
				uses: 'item',
				itemIdentifier: 'vicious-mockery',
				triggers: ['onEnemyMiss'],
				enemyWithin: 12,
				how: 'button',
				asReaction: true,
			}),
		]);
	});

	it('casts it at the enemy that missed, with double damage', () => {
		expect(item.system.rules[0]).toMatchObject({ atEnemy: true, damageMultiplier: 2 });
	});

	it('keeps the rulebook text', () => {
		expect(item.system.description).toBe(
			'<p><strong>Reaction</strong> (when an enemy within Range 12 misses an attack): You may cast Vicious Mockery at them; it deals double damage when cast this way.</p>',
		);
	});
});

describe('Vengeful Blast pack item', () => {
	const item = packItem(
		'packs/classFeatures/core/shadowmancer/greater-invocations/vengeful-blast.json',
	);

	it('offers Shadow Blast as a reaction when any minion dies', () => {
		expect(item.system.rules).toEqual([
			expect.objectContaining({
				type: 'useItemFree',
				disabled: false,
				uses: 'item',
				itemIdentifier: 'shadow-blast',
				triggers: ['onMinionDeath'],
				how: 'button',
				asReaction: true,
			}),
		]);
	});

	it('is free of the use limit, so a Shadow Blast this turn does not stop it', () => {
		expect(item.system.rules[0].freeOf).toContain('uses');
	});

	it('keeps the rulebook text', () => {
		expect(item.system.description).toBe(
			'<p>Whenever a minion dies, you may cast Shadow Blast as a reaction (even if you already cast it this turn).</p>',
		);
	});
});
