import { UseOptionRule } from '../useOption.js';

const pick = { name: 'Smite', damage: '5', damageType: 'radiant', lowerArmorSteps: 0 };
const dataModel = foundry.abstract.DataModel as unknown as Record<string, unknown>;

describe('a Spell or Attack Option for melee weapons', () => {
	// Foundry's DataModel has a no-op validateJoint that rules call first; the mock has none.
	beforeAll(() => {
		dataModel.validateJoint = () => undefined;
	});
	afterAll(() => {
		delete dataModel.validateJoint;
	});

	it('fails validation without a pick, and says why', () => {
		expect(() => UseOptionRule.validateJoint({ target: 'meleeWeapon', picks: [] })).toThrow(
			'An option for melee weapons needs at least one pick.',
		);
	});

	it('passes with a pick', () => {
		expect(() =>
			UseOptionRule.validateJoint({ target: 'meleeWeapon', picks: [pick] }),
		).not.toThrow();
	});

	it('needs no pick as an option for spells', () => {
		expect(() => UseOptionRule.validateJoint({ target: 'spell', picks: [] })).not.toThrow();
	});
});

describe('the cost words of a Spell Option for a creature that does not own it yet', () => {
	function optionWith(data: Record<string, unknown>) {
		const rule = new UseOptionRule({ type: 'useOption' } as never, { strict: false });
		Object.assign(rule, { target: 'spell', spendMode: 'fixed', ...data });
		return rule;
	}

	const hero = { getRollData: () => ({ attributes: { hp: { value: 18, max: 18 } } }) };

	// Foundry's Roll reads floor(); the Roll mock reads it from the globals.
	beforeEach(() => {
		vi.stubGlobal('floor', Math.floor);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('keeps a roll as it is', () => {
		expect(optionWith({ kind: 'wounds', amount: '1d4' }).costTextFor(hero)).toBe('1d4 Wounds');
	});

	it("reads a formula against that creature's data", () => {
		const reprisal = optionWith({ kind: 'hp', amount: 'floor(@attributes.hp.max / 2)' });

		expect(reprisal.costTextFor(hero)).toBe('9 HP');
	});

	it('has no words for a cost whose amount the player chooses', () => {
		expect(optionWith({ kind: 'mana', spendMode: 'variable', amount: '' }).costTextFor(hero)).toBe(
			null,
		);
	});
});

describe('the resources a Spell or Attack Option can cost', () => {
	it('offers the resources of one amount, not Hit Dice', () => {
		const schema = UseOptionRule.defineSchema() as unknown as {
			kind: { choices(): Record<string, string> };
		};

		expect(Object.keys(schema.kind.choices())).toEqual(['mana', 'hp', 'tempHp', 'wounds']);
	});
});
