import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import { itemIdentifier } from '../../../utils/documents/identifierFromName.js';

const SPELLBLADE = join(
	process.cwd(),
	'packs/classFeatures/core/commander/commander-subclasses/spellblade',
);
const PACK = 'Compendium.nimble.nimble-class-features.Item.';

const read = (file: string) => JSON.parse(readFileSync(join(SPELLBLADE, file), 'utf-8'));

const arcaneCommand = read('arcane-command.json');
const keepRules = (arcaneCommand.system.rules as Array<Record<string, unknown>>).filter(
	(rule) => rule.type === 'keepItem',
);

/** Each empowered version and the Commander's Order it empowers (Heroes 2.0.2, Arcane Command). */
const EMPOWERED = [
	['withering-strike.json', 'coordinated-strike'],
	['glimmering-decree.json', 'face-me'],
	['borne-upon-the-wind.json', 'move-it-move-it'],
	['crystalline-armor.json', 'hold-the-line'],
	['flashstep.json', 'reposition'],
	['rising-phoenix.json', 'i-can-do-this-all-day'],
] as const;

const ORDERS = EMPOWERED.map(([, order]) => order);

function keptFor(file: string) {
	const uuid = `${PACK}${read(file)._id}`;
	return keepRules.filter((rule) => rule.uuid === uuid);
}

const keeps = (rule: Record<string, unknown>, tags: string[]) =>
	new Predicate(rule.predicate as never).test(new Set(tags));

describe('Arcane Command keeps the empowered version of each Commander Order the hero has', () => {
	it('has one Keep Item rule per empowered version', () => {
		expect(keepRules).toHaveLength(EMPOWERED.length);
	});

	it.each(EMPOWERED)('%s is kept while the hero has feature:%s', (file, order) => {
		const [rule] = keptFor(file);
		expect(rule).toBeDefined();
		expect(keeps(rule, [`feature:${order}`])).toBe(true);
	});

	it.each(EMPOWERED)('%s is not kept without feature:%s', (file, order) => {
		const [rule] = keptFor(file);
		const otherOrders = ORDERS.filter((other) => other !== order).map((tag) => `feature:${tag}`);
		expect(keeps(rule, otherOrders)).toBe(false);
	});
});

const COMMANDER = join(process.cwd(), 'packs/classFeatures/core/commander');

function commanderIdentifiers(dir = COMMANDER): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return commanderIdentifiers(path);
		if (!entry.name.endsWith('.json')) return [];
		const item = JSON.parse(readFileSync(path, 'utf-8'));
		return [itemIdentifier(item.system?.identifier, item.name)];
	});
}

describe('each empowered version replaces the Commander Order it empowers', () => {
	it.each(EMPOWERED)('%s replaces %s', (file, order) => {
		const replaces = (read(file).system.rules as Array<Record<string, unknown>>).filter(
			(rule) => rule.type === 'replaceFeature',
		);
		expect(replaces.map((rule) => [rule.feature, rule.disabled])).toEqual([[order, false]]);
	});

	it.each(ORDERS)('%s is the identifier of one Commander feature', (order) => {
		expect(commanderIdentifiers().filter((identifier) => identifier === order)).toHaveLength(1);
	});
});
