import { describe, expect, it, vi } from 'vitest';
import { getSituationalRollModeOptions } from '../CheckRollDialog.utils.js';

// getSituationalRollModeOptions drives real SituationalRollModeRule instances in
// production, but its own logic (the filter chain, the target-key mapping, the label
// fallback) only depends on the rule's public methods, so lightweight fakes isolate it.
function createRule(overrides: Record<string, unknown> = {}) {
	return {
		type: 'situationalRollMode',
		id: 'rule-id',
		label: 'Against fear',
		value: 1,
		parentDocument: {
			name: 'Haunted Past',
			uuid: 'Item.hp1',
			img: 'icons/backgrounds/haunted-past.webp',
		},
		iconPath: vi.fn(() => 'icons/backgrounds/haunted-past.webp'),
		appliesTo: vi.fn(() => true),
		offersAdjustment: vi.fn(() => true),
		matchesRoll: vi.fn(() => true),
		...overrides,
	};
}

function createActor(rules: unknown[]) {
	return { rules } as never;
}

const willSave = { type: 'savingThrow', saveKey: 'will' } as const;

describe('getSituationalRollModeOptions', () => {
	it('gives the value for each stack when the rule says so', () => {
		const each = createRule({ value: 1, perStack: true, stacks: 3 });
		const once = createRule({ id: 'once', value: 1, perStack: false, stacks: 3 });

		const values = getSituationalRollModeOptions(createActor([each, once]), willSave).map(
			(option) => option.value,
		);

		expect(values).toEqual([3, 1]);
	});

	describe('target key mapping', () => {
		it('passes the save key for saving throws', () => {
			const rule = createRule();
			getSituationalRollModeOptions(createActor([rule]), { type: 'savingThrow', saveKey: 'will' });
			expect(rule.matchesRoll).toHaveBeenCalledWith('savingThrow', 'will', []);
		});

		it('passes the ability key for ability checks', () => {
			const rule = createRule();
			getSituationalRollModeOptions(createActor([rule]), {
				type: 'abilityCheck',
				abilityKey: 'strength',
			});
			expect(rule.matchesRoll).toHaveBeenCalledWith('abilityCheck', 'strength', []);
		});

		it('passes the skill key for skill checks', () => {
			const rule = createRule();
			getSituationalRollModeOptions(createActor([rule]), {
				type: 'skillCheck',
				skillKey: 'stealth',
			});
			expect(rule.matchesRoll).toHaveBeenCalledWith('skillCheck', 'stealth', []);
		});

		// Initiative has no key of its own, and passing along whichever key happened to
		// be in the roll data would let an unrelated rule match.
		it('passes no key for initiative', () => {
			const rule = createRule();
			getSituationalRollModeOptions(createActor([rule]), {
				type: 'initiative',
				saveKey: 'will',
			});
			expect(rule.matchesRoll).toHaveBeenCalledWith('initiative', undefined, []);
		});
	});

	describe('filtering', () => {
		it('returns nothing without an actor', () => {
			expect(getSituationalRollModeOptions(null, willSave)).toEqual([]);
			expect(getSituationalRollModeOptions(undefined, willSave)).toEqual([]);
		});

		it('tolerates an actor with no rules', () => {
			expect(getSituationalRollModeOptions({}, willSave)).toEqual([]);
		});

		it('excludes rules of a different type', () => {
			const rule = createRule({ type: 'savingThrowRollMode' });
			expect(getSituationalRollModeOptions(createActor([rule]), willSave)).toEqual([]);
		});

		it('excludes rules that offer no adjustment', () => {
			const rule = createRule({ offersAdjustment: vi.fn(() => false) });
			expect(getSituationalRollModeOptions(createActor([rule]), willSave)).toEqual([]);
		});

		it('excludes rules that do not match the roll', () => {
			const rule = createRule({ matchesRoll: vi.fn(() => false) });
			expect(getSituationalRollModeOptions(createActor([rule]), willSave)).toEqual([]);
		});

		it('excludes rules whose predicate fails', () => {
			const rule = createRule({ appliesTo: vi.fn(() => false) });
			expect(getSituationalRollModeOptions(createActor([rule]), willSave)).toEqual([]);
		});

		it('returns every matching rule', () => {
			const rules = [createRule({ id: 'a' }), createRule({ id: 'b' })];
			expect(getSituationalRollModeOptions(createActor(rules), willSave)).toHaveLength(2);
		});
	});

	describe('option shape', () => {
		it('carries the label, icon, and adjustment', () => {
			const rule = createRule({ value: -2 });
			expect(getSituationalRollModeOptions(createActor([rule]), willSave)[0]).toMatchObject({
				label: 'Against fear',
				icon: 'icons/backgrounds/haunted-past.webp',
				value: -2,
			});
		});

		it('falls back to the item name when the rule has no label', () => {
			const rule = createRule({ label: '' });
			expect(getSituationalRollModeOptions(createActor([rule]), willSave)[0]?.label).toBe(
				'Haunted Past',
			);
		});

		it('falls back to the rule type name when neither label nor item name exists', () => {
			const rule = createRule({ label: '', parentDocument: undefined });
			expect(getSituationalRollModeOptions(createActor([rule]), willSave)[0]?.label).toBe(
				'Situational Roll Mode',
			);
		});

		// Rule ids are only unique within an item, so two copies of the same item would
		// otherwise share a key and collapse into one checkbox.
		it('scopes the key by item uuid so same-id rules on different items stay distinct', () => {
			const rules = [
				createRule({ parentDocument: { name: 'Haunted Past', uuid: 'Item.hp1' } }),
				createRule({ parentDocument: { name: 'Haunted Past', uuid: 'Item.hp2' } }),
			];
			const keys = getSituationalRollModeOptions(createActor(rules), willSave).map((o) => o.key);
			expect(keys).toEqual(['Item.hp1:rule-id', 'Item.hp2:rule-id']);
			expect(new Set(keys).size).toBe(2);
		});
	});
});

describe('the tags of the roll', () => {
	const keepTag = 'save:keep:concentration';
	const onlyForTheTag = () =>
		createRule({
			appliesTo: vi.fn((domain?: Iterable<string>) => [...(domain ?? [])].includes(keepTag)),
		});
	const actor = (rules: unknown[]) =>
		({ rules, getDomain: () => new Set(['self:concentration']) }) as never;
	const strengthSave = { type: 'savingThrow', saveKey: 'strength' } as const;

	it('a rule that only the roll tags make apply is offered ticked', () => {
		const [option] = getSituationalRollModeOptions(actor([onlyForTheTag()]), {
			...strengthSave,
			rollTags: [keepTag],
		});

		expect(option).toMatchObject({ value: 1, on: true });
	});

	it('a save from a card offers the per-stack rule of that save ticked, once for each stack', () => {
		const fromTag = 'save:from:confounding-pheromones';
		const counter = createRule({
			perStack: true,
			stacks: 2,
			appliesTo: vi.fn((domain?: Iterable<string>) => [...(domain ?? [])].includes(fromTag)),
		});

		const [option] = getSituationalRollModeOptions(actor([counter]), {
			type: 'savingThrow',
			saveKey: 'will',
			rollTags: ['save:from', fromTag],
		});

		expect(option).toMatchObject({ value: 2, on: true });
	});

	it('without the tag the rule is not offered, and a rule that applies anyway starts off', () => {
		expect(getSituationalRollModeOptions(actor([onlyForTheTag()]), strengthSave)).toEqual([]);

		const [option] = getSituationalRollModeOptions(actor([createRule()]), {
			...strengthSave,
			rollTags: [keepTag],
		});
		expect(option.on).toBe(false);
	});
});

describe('ticks from allies', () => {
	const FRIENDLY = 1;
	const NEUTRAL = 0;
	const HOSTILE = -1;

	type FakeToken = {
		uuid: string;
		name?: string;
		hidden?: boolean;
		disposition: number;
		actor: Record<string, unknown> | null;
		parent?: { tokens: FakeToken[] };
	};

	const leader = (reach = 6, overrides: Record<string, unknown> = {}) =>
		createRule({
			id: 'leader',
			label: 'Against fear and charm',
			parentDocument: { name: 'Leader of the Pack', uuid: 'Item.lotp' },
			allyReach: vi.fn(() => reach),
			...overrides,
		});

	/** A scene with the roller and these other tokens; `spaces` is each token's distance. */
	function scene(
		roller: { rules?: unknown[]; disposition?: number },
		others: Array<{
			name: string;
			spaces: number;
			disposition?: number;
			hidden?: boolean;
			rules: unknown[];
		}>,
	) {
		const tokens: FakeToken[] = [];
		const rollerActor: Record<string, unknown> = {
			uuid: 'Actor.roller',
			name: 'Roller',
			rules: roller.rules ?? [],
		};
		const rollerToken: FakeToken = {
			uuid: 'Scene.s.Token.roller',
			disposition: roller.disposition ?? FRIENDLY,
			actor: rollerActor,
		};
		rollerActor.token = rollerToken;
		tokens.push(rollerToken);
		const spaces = new Map<string, number>();
		for (const other of others) {
			const token: FakeToken = {
				uuid: `Scene.s.Token.${other.name}`,
				disposition: other.disposition ?? FRIENDLY,
				hidden: other.hidden ?? false,
				name: other.name,
				actor: { uuid: `Actor.${other.name}`, name: `${other.name} (actor)`, rules: other.rules },
			};
			spaces.set(token.uuid, other.spaces);
			tokens.push(token);
		}
		for (const token of tokens) token.parent = { tokens };
		const measure = (_a: unknown, b: { uuid: string }) => spaces.get(b.uuid) ?? 0;
		return { actor: rollerActor as never, measure };
	}

	const labels = (options: { label: string }[]) => options.map((option) => option.label);

	it("gives the tick of an ally within the rule's spaces, with the ally's name", () => {
		const { actor, measure } = scene({}, [{ name: 'Kira', spaces: 6, rules: [leader()] }]);

		const options = getSituationalRollModeOptions(actor, willSave, measure);

		expect(labels(options)).toEqual(['Against fear and charm (from Kira)']);
		expect(options[0]).toMatchObject({ value: 1, on: false });
	});

	it('gives no tick from an ally out of range, an enemy, a neutral creature or a hidden token', () => {
		const { actor, measure } = scene({}, [
			{ name: 'Far', spaces: 7, rules: [leader()] },
			{ name: 'Foe', spaces: 1, disposition: HOSTILE, rules: [leader()] },
			{ name: 'Deer', spaces: 1, disposition: NEUTRAL, rules: [leader()] },
			{ name: 'Hidden', spaces: 1, hidden: true, rules: [leader()] },
		]);

		expect(getSituationalRollModeOptions(actor, willSave, measure)).toEqual([]);
	});

	it('gives no tick from a rule that is only for its owner', () => {
		const { actor, measure } = scene({}, [{ name: 'Kira', spaces: 1, rules: [leader(0)] }]);

		expect(getSituationalRollModeOptions(actor, willSave, measure)).toEqual([]);
	});

	it('gives one tick for each ally with the rule, so two heroes give two', () => {
		const { actor, measure } = scene({}, [
			{ name: 'Kira', spaces: 2, rules: [leader()] },
			{ name: 'Bram', spaces: 3, rules: [leader()] },
		]);

		const options = getSituationalRollModeOptions(actor, willSave, measure);

		expect(labels(options)).toEqual([
			'Against fear and charm (from Kira)',
			'Against fear and charm (from Bram)',
		]);
		expect(new Set(options.map((option) => option.key)).size).toBe(2);
	});

	it('gives the owner their own tick once, as they are not their own ally', () => {
		const { actor, measure } = scene({ rules: [leader()] }, []);

		expect(labels(getSituationalRollModeOptions(actor, willSave, measure))).toEqual([
			'Against fear and charm',
		]);
	});

	it("reads the ally rule's condition for its owner, and the kind of roll for the roller", () => {
		const closed = leader(6, { appliesTo: vi.fn(() => false) });
		const open = leader(6);
		const { actor, measure } = scene({}, [
			{ name: 'Kira', spaces: 1, rules: [closed] },
			{ name: 'Bram', spaces: 1, rules: [open] },
		]);

		const options = getSituationalRollModeOptions(actor, willSave, measure);

		expect(closed.appliesTo).toHaveBeenCalledWith();
		expect(open.matchesRoll).toHaveBeenCalledWith('savingThrow', 'will', []);
		expect(labels(options)).toEqual(['Against fear and charm (from Bram)']);
	});

	it('gives no ally tick and no error to a creature with no token', () => {
		const rule = leader();
		expect(getSituationalRollModeOptions(createActor([rule]), willSave)).toHaveLength(1);
	});
});

describe('one reason gives advantage once', () => {
	const keenSenses = { name: 'Keen Senses', uuid: 'Item.keen' };
	const perceptionAdvantage = {
		type: 'skillRollMode',
		parentDocument: keenSenses,
		stepFor: (skill: string) => (skill === 'perception' ? 1 : 0),
	};
	const assessTick = createRule({
		id: 'assess',
		label: 'Assess',
		checkType: 'assess',
		parentDocument: keenSenses,
	});
	const assess = (skillKey: string) =>
		({ type: 'skillCheck', skillKey, rollTags: ['roll:assess'] }) as const;

	it('leaves out the tick of a feature that already gives this roll advantage', () => {
		const options = getSituationalRollModeOptions(
			createActor([perceptionAdvantage, assessTick]),
			assess('perception'),
		);

		expect(options).toEqual([]);
	});

	it('keeps the tick on a roll that the feature does not already give advantage', () => {
		const options = getSituationalRollModeOptions(
			createActor([perceptionAdvantage, assessTick]),
			assess('insight'),
		);

		expect(options.map((option) => option.label)).toEqual(['Assess']);
	});
});

describe('old skill check ticks and Escape rolls', () => {
	const feature = { name: 'Nimble Feet', uuid: 'Item.feet' };

	it('keeps a skill check tick of a feature that also gives that skill advantage', () => {
		const tick = createRule({
			id: 'stealth',
			label: 'In the dark',
			checkType: 'skillCheck',
			parentDocument: feature,
		});
		const fixed = { type: 'skillRollMode', parentDocument: feature, stepFor: () => 1 };

		const options = getSituationalRollModeOptions(createActor([fixed, tick]), {
			type: 'skillCheck',
			skillKey: 'stealth',
		});

		expect(options.map((option) => option.label)).toEqual(['In the dark']);
	});

	it('gives a feature one tick on an Escape save, not its save tick too', () => {
		const saveTick = createRule({
			id: 'save',
			label: 'Against Grappled',
			checkType: 'savingThrow',
			parentDocument: feature,
		});
		const escapeTick = createRule({
			id: 'escape',
			label: 'Against Grappled',
			checkType: 'escape',
			parentDocument: feature,
			matchesRoll: vi.fn((_type: string, _key: string, tags: string[]) =>
				tags.includes('roll:escape'),
			),
		});
		const actor = createActor([saveTick, escapeTick]);

		const onEscape = getSituationalRollModeOptions(actor, {
			type: 'savingThrow',
			saveKey: 'strength',
			rollTags: ['roll:escape'],
		});
		const plain = getSituationalRollModeOptions(actor, {
			type: 'savingThrow',
			saveKey: 'strength',
		});

		expect(onEscape.map((option) => option.key)).toEqual(['Item.feet:escape']);
		expect(plain.map((option) => option.key)).toEqual(['Item.feet:save']);
	});
});
