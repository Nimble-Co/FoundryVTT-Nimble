import { fireEvent, render } from '@testing-library/svelte';
import { createSubscriber } from 'svelte/reactivity';
import { describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { newMoment } from '#utils/lastsUntil/momentActorTransform.js';
import type { Moment } from '#utils/lastsUntil/momentReached.js';
import localize from '#utils/localize.js';
import EffectLastsUntilTab from '../EffectLastsUntilTab.svelte';

const LU = 'NIMBLE.effectSheet.lastsUntil';
const word = (key: string, data?: Record<string, string>) => localize(key, data);

/** Like a document: plain data, and a `reactive` getter that a database update wakes. */
function makeEffect(lastsUntil: Moment[], duration: object = { value: null }) {
	let wake = () => {};
	const subscribe = createSubscriber((update) => {
		wake = update;
		return () => {
			wake = () => {};
		};
	});
	const effect = {
		duration,
		system: { lastsUntil, escape: { dc: '', saves: ['strength', 'dexterity'] } },
		update: vi.fn(async (data: Record<string, unknown>) => {
			if ('system.lastsUntil' in data) {
				effect.system = { ...effect.system, lastsUntil: data['system.lastsUntil'] as Moment[] };
			}
			wake();
		}),
		get reactive() {
			subscribe();
			return effect;
		},
	};
	return effect;
}

function renderTab(effect: ReturnType<typeof makeEffect>) {
	return render(EffectLastsUntilTab, { effect: effect as never });
}

const field = (container: HTMLElement, label: string) =>
	container.querySelector(`[aria-label="${word(`${LU}.fields.${label}`)}"]`) as
		| HTMLSelectElement
		| HTMLInputElement;

const saved = (effect: ReturnType<typeof makeEffect>) =>
	(effect.update.mock.calls.at(-1) as unknown as [Record<string, Moment[]>])[0][
		'system.lastsUntil'
	];

describe('EffectLastsUntilTab', () => {
	it('says that an effect with no moment stays until someone removes it', () => {
		const { container } = renderTab(makeEffect([]));

		expect(container.textContent).toContain(word(`${LU}.none`));
		expect(container.textContent).toContain(word(`${LU}.until`));
	});

	it("reads a condition's own Lasts Until for an effect on an item, never on a creature", () => {
		const config = CONFIG as unknown as { statusEffects?: unknown };
		const saved = config.statusEffects;
		config.statusEffects = [
			{ id: 'dazed', name: 'Dazed', system: { lastsUntil: [newMoment('turn')] } },
		];
		const withStatus = (parent: unknown) =>
			Object.assign(makeEffect([]), { statuses: new Set(['dazed']), parent });
		const onItem = renderTab(withStatus(Object.create(Item.prototype)));
		const onCreature = renderTab(withStatus(Object.create(Actor.prototype)));
		config.statusEffects = saved;

		expect(onItem.container.textContent).toContain(word(`${LU}.untilRemoved`));
		expect(onItem.container.textContent).not.toContain(word(`${LU}.none`));
		expect(onCreature.container.textContent).toContain(word(`${LU}.none`));
		expect(onCreature.container.textContent).not.toContain(word(`${LU}.untilRemoved`));
	});

	it('shows an older core duration, which still ends the effect', () => {
		const { container } = renderTab(makeEffect([], { value: 1, units: 'rounds' }));

		const duration = `1 ${word('EFFECT.DURATION.UNITS.rounds')}`;
		expect(container.textContent).toContain(word(`${LU}.coreDuration`, { duration }));
		expect(container.textContent).not.toContain(word(`${LU}.none`));
	});

	it('names each moment row for a screen reader', () => {
		const { container } = renderTab(makeEffect([newMoment('turn'), newMoment('time')]));

		const rows = container.querySelectorAll('.nimble-lasts-until__row[role="group"]');
		const groups = [...rows].map((group) => group.getAttribute('aria-label'));
		expect(groups).toEqual([
			word(`${LU}.moment`, { number: '1' }),
			word(`${LU}.moment`, { number: '2' }),
		]);
	});

	it('adds a moment from "add a moment..."', async () => {
		const effect = makeEffect([]);
		const { container } = renderTab(effect);

		await fireEvent.change(field(container, 'add'), { target: { value: 'turn' } });

		expect(saved(effect)).toEqual([newMoment('turn')]);
		expect(field(container, 'boundary')?.value, 'the new row shows').toBe('end');
	});

	it('reads a turn moment as its words, and a change saves the moment', async () => {
		const effect = makeEffect([newMoment('turn')]);
		const { container } = renderTab(effect);

		expect(field(container, 'boundary').value).toBe('end');
		expect(field(container, 'clock').value).toBe('holder');
		expect(field(container, 'span').value).toBe('nextTurn');

		await fireEvent.change(field(container, 'clock'), { target: { value: 'source' } });

		expect(saved(effect)).toEqual([{ ...newMoment('turn'), clock: 'source' }]);
	});

	it('a round has no Clock select', () => {
		const effect = makeEffect([{ ...newMoment('turn'), span: 'nextRound', clock: null }]);
		const { container } = renderTab(effect);

		expect(field(container, 'clock')).toBeNull();
		expect(container.textContent).toContain(` ${word(`${LU}.the`)} `);
	});

	it('a time moment saves a whole number', async () => {
		const effect = makeEffect([newMoment('time')]);
		const { container } = renderTab(effect);

		await fireEvent.change(field(container, 'value'), { target: { value: '3' } });

		expect(saved(effect)).toEqual([{ ...newMoment('time'), value: 3 }]);
	});

	it('an event offers the events of its subject', async () => {
		const effect = makeEffect([newMoment('event')]);
		const { container } = renderTab(effect);
		const events = () =>
			[...(field(container, 'event') as HTMLSelectElement).options].map((option) => option.value);

		expect(events()).toContain('move');
		expect(events()).not.toContain('useAgain');

		await fireEvent.change(field(container, 'subject'), { target: { value: 'source' } });

		expect(saved(effect)).toEqual([{ ...newMoment('event'), who: 'source' }]);
	});

	it('another effect ends: a name field', async () => {
		const effect = makeEffect([newMoment('effectEnds')]);
		const { container } = renderTab(effect);

		await fireEvent.change(field(container, 'effectName'), { target: { value: 'Rage' } });

		expect(saved(effect)).toEqual([{ ...newMoment('effectEnds'), effectName: 'Rage' }]);
	});

	it('the turn list counts up to the 5th next turn', async () => {
		const effect = makeEffect([newMoment('turn')]);
		const { container } = renderTab(effect);

		await fireEvent.change(field(container, 'span'), { target: { value: 'nextTurn:2' } });

		expect(saved(effect)).toEqual([{ ...newMoment('turn'), value: 2 }]);
	});

	it('"combat ends" counts up to the 5th combat end, with no subject or event', async () => {
		const effect = makeEffect([newMoment('combatEnd')]);
		const { container } = renderTab(effect);
		const counts = [...(field(container, 'combatCount') as HTMLSelectElement).options];

		expect(counts.map((option) => option.textContent?.trim())).toEqual([
			word(`${LU}.combatCount.1`),
			word(`${LU}.combatCount.2`),
			word(`${LU}.combatCount.3`),
			word(`${LU}.combatCount.4`),
			word(`${LU}.combatCount.5`),
		]);
		expect(field(container, 'subject')).toBeNull();
		expect(field(container, 'event')).toBeNull();
		expect(container.textContent).not.toContain('combatEnd');

		await fireEvent.change(field(container, 'combatCount'), { target: { value: '2' } });

		expect(saved(effect)).toEqual([{ ...newMoment('combatEnd'), value: 2 }]);
	});

	it('"take damage" turns a damage type on', async () => {
		const nimble = CONFIG.NIMBLE as { damageTypes?: unknown };
		const before = nimble.damageTypes;
		nimble.damageTypes = { fire: 'Fire', radiant: 'Radiant' };
		const takeDamage = { ...newMoment('event'), event: 'takeDamage' as const };
		const effect = makeEffect([takeDamage]);
		const { getByRole } = renderTab(effect);

		await fireEvent.click(getByRole('button', { name: 'Fire' }));

		expect(saved(effect)).toEqual([{ ...takeDamage, damageTypes: ['fire'] }]);
		nimble.damageTypes = before;
	});

	it('"gain" picks a condition, or shows a name field for an effect', async () => {
		const config = CONFIG as { statusEffects?: unknown };
		const before = config.statusEffects;
		config.statusEffects = [{ id: 'incapacitated', name: 'Incapacitated' }];
		const gain = { ...newMoment('event'), event: 'gain' as const };
		const effect = makeEffect([gain]);
		const { container } = renderTab(effect);
		const pick = container.querySelector(
			`[aria-label="${word(`${LU}.gainLabel`)}"]`,
		) as HTMLSelectElement;

		await fireEvent.change(pick, { target: { value: 'incapacitated' } });
		expect(saved(effect)).toEqual([{ ...gain, effectName: 'incapacitated' }]);

		await fireEvent.change(pick, { target: { value: '__named' } });
		expect(field(container, 'effectName')).not.toBeNull();
		config.statusEffects = before;
	});

	it('an "an effect named..." pick moves up with its row when a row above is removed', async () => {
		const gain = { ...newMoment('event'), event: 'gain' as const };
		const effect = makeEffect([newMoment('turn'), gain]);
		const { container } = renderTab(effect);
		const pick = container.querySelector(
			`[aria-label="${word(`${LU}.gainLabel`)}"]`,
		) as HTMLSelectElement;
		await fireEvent.change(pick, { target: { value: '__named' } });

		const [first] = container.querySelectorAll(
			`[aria-label^="${word(`${LU}.remove`, { number: '1' }).slice(0, -1)}"]`,
		);
		await fireEvent.click(first);

		expect(saved(effect)).toEqual([gain]);
		expect(field(container, 'effectName')).not.toBeNull();
	});

	describe('only if a condition is true', () => {
		const TINY = { 'self:size': 'tiny' };
		const takeDamage = { ...newMoment('event'), event: 'takeDamage' as const };
		const choices = (container: HTMLElement) =>
			[
				...container.querySelectorAll(`[aria-label="${word(`${LU}.fields.onlyIf`)}"]`),
			] as HTMLSelectElement[];
		const conditionRows = (container: HTMLElement) =>
			container.querySelectorAll('.nimble-predicate-builder__row');

		it('each kind of line has the choice, and "in every case" is the default', () => {
			const lines = (['turn', 'time', 'event', 'effectEnds', 'combatEnd'] as const).map(newMoment);
			const { container } = renderTab(makeEffect(lines));

			expect(choices(container)).toHaveLength(5);
			for (const choice of choices(container)) {
				expect(choice.value).toBe('always');
				expect([...choice.options].map((option) => option.textContent?.trim())).toEqual([
					word(`${LU}.onlyIf.always`),
					word(`${LU}.onlyIf.condition`),
				]);
			}
			expect(container.querySelector('.nimble-predicate-builder')).toBeNull();
		});

		it('shows the condition rows of a line that has them', () => {
			const { container } = renderTab(
				makeEffect([newMoment('turn'), { ...takeDamage, predicate: TINY }]),
			);

			expect(choices(container).map((choice) => choice.value)).toEqual(['always', 'condition']);
			expect(conditionRows(container)).toHaveLength(1);
			const [key, value] = conditionRows(container)[0].querySelectorAll('input');
			expect(key.value).toBe('self:size');
			expect(value.value).toBe('tiny');
		});

		it('"only if a condition is true" shows the condition rows, and a row saves the condition', async () => {
			const effect = makeEffect([takeDamage]);
			const { container, getByRole } = renderTab(effect);

			await fireEvent.change(choices(container)[0], { target: { value: 'condition' } });
			expect(effect.update).not.toHaveBeenCalled();
			expect(container.textContent).toContain(word(`${LU}.conditionIntro`));

			await fireEvent.click(
				getByRole('button', { name: word('NIMBLE.rulesBuilder.predicateAddCondition') }),
			);
			const [key, value] = conditionRows(container)[0].querySelectorAll('input');
			await fireEvent.input(key, { target: { value: 'self:size' } });
			await fireEvent.change(key);
			await fireEvent.input(value, { target: { value: 'tiny' } });
			await fireEvent.change(value);

			expect(saved(effect)).toEqual([{ ...takeDamage, predicate: TINY }]);
			expect(choices(container)[0].value).toBe('condition');
		});

		it('"in every case" removes the condition', async () => {
			const effect = makeEffect([{ ...takeDamage, predicate: TINY }]);
			const { container } = renderTab(effect);

			await fireEvent.change(choices(container)[0], { target: { value: 'always' } });

			expect(saved(effect)).toEqual([{ ...takeDamage, predicate: {} }]);
			expect(container.querySelector('.nimble-predicate-builder')).toBeNull();
		});

		it('a change to the line keeps its condition', async () => {
			const effect = makeEffect([{ ...takeDamage, predicate: TINY }]);
			const { container } = renderTab(effect);

			await fireEvent.change(field(container, 'event'), { target: { value: 'attack' } });

			expect(saved(effect)).toEqual([
				{ ...takeDamage, event: 'attack', damageTypes: [], predicate: TINY },
			]);
		});

		it('the choice moves up with its row when a row above is removed', async () => {
			const effect = makeEffect([newMoment('turn'), takeDamage]);
			const { container } = renderTab(effect);
			await fireEvent.change(choices(container)[1], { target: { value: 'condition' } });

			const [first] = container.querySelectorAll(
				`[aria-label^="${word(`${LU}.remove`, { number: '1' }).slice(0, -1)}"]`,
			);
			await fireEvent.click(first);

			expect(saved(effect)).toEqual([takeDamage]);
			expect(choices(container).map((choice) => choice.value)).toEqual(['condition']);
		});
	});

	it('the trash removes that moment only', async () => {
		const effect = makeEffect([newMoment('turn'), newMoment('time')]);
		const { container } = renderTab(effect);

		const [first] = container.querySelectorAll(
			`[aria-label^="${word(`${LU}.remove`, { number: '1' }).slice(0, -1)}"]`,
		);
		await fireEvent.click(first);

		expect(saved(effect)).toEqual([newMoment('time')]);
	});

	describe('turn counts', () => {
		const COUNTS = `flags.${SYSTEM_ID}.turnsSeen`;
		const counted = (moments: Moment[], turnsSeen: number[]) =>
			Object.assign(makeEffect(moments), { flags: { [SYSTEM_ID]: { turnsSeen } } });
		const lastUpdate = (effect: ReturnType<typeof makeEffect>) =>
			effect.update.mock.calls.at(-1)?.[0] as Record<string, unknown>;
		const removeRow = async (container: HTMLElement, number: number) => {
			const buttons = container.querySelectorAll(
				`[aria-label^="${word(`${LU}.remove`, { number: '1' }).slice(0, -1)}"]`,
			);
			await fireEvent.click(buttons[number - 1]);
		};

		it('the counts below a removed moment move up with their moments, in the same update', async () => {
			const effect = counted([newMoment('turn'), newMoment('time'), newMoment('turn')], [1, 0, 2]);
			const { container } = renderTab(effect);

			await removeRow(container, 2);

			expect(lastUpdate(effect)).toEqual({
				'system.lastsUntil': [newMoment('turn'), newMoment('turn')],
				[COUNTS]: [1, 2],
			});
		});

		it('a removed moment with no count changes no count', async () => {
			const effect = counted([newMoment('turn'), newMoment('time')], [1]);
			const { container } = renderTab(effect);

			await removeRow(container, 2);

			expect(lastUpdate(effect)).not.toHaveProperty(COUNTS);
		});

		it('a count stays while the moment counts the same turns', async () => {
			const effect = counted([{ ...newMoment('turn'), value: 3 }], [2]);
			const { container } = renderTab(effect);

			await fireEvent.change(field(container, 'span'), { target: { value: 'nextTurn:4' } });

			expect(lastUpdate(effect)).not.toHaveProperty(COUNTS);
		});

		it('a count of combat ends stays when the count changes', async () => {
			const effect = counted([{ ...newMoment('combatEnd'), value: 3 }], [1]);
			const { container } = renderTab(effect);

			await fireEvent.change(field(container, 'combatCount'), { target: { value: '2' } });

			expect(lastUpdate(effect)).not.toHaveProperty(COUNTS);
		});

		it('a count goes back to 0 when the moment counts other turns', async () => {
			const effect = counted([{ ...newMoment('turn'), value: 3 }], [2]);
			const { container } = renderTab(effect);

			await fireEvent.change(field(container, 'clock'), { target: { value: 'source' } });

			expect(lastUpdate(effect)).toMatchObject({ [COUNTS]: [0] });
		});
	});

	it('saves the Escape DC', async () => {
		const effect = makeEffect([]);
		const { container } = renderTab(effect);

		const dc = container.querySelector(
			`[aria-label="${word('NIMBLE.effectSheet.escape.dcLabel')}"]`,
		) as HTMLInputElement;
		await fireEvent.change(dc, { target: { value: ' 10 + @intelligence ' } });

		expect(effect.update).toHaveBeenCalledWith({
			'system.escape.dc': '10 + @intelligence',
			'system.escape.noDc': false,
		});
	});

	const noDcButton = (container: HTMLElement) =>
		[...container.querySelectorAll('button')].find(
			(button) => button.textContent?.trim() === word('NIMBLE.effectSheet.escape.noDc'),
		) as HTMLButtonElement;
	const dcField = (container: HTMLElement) =>
		container.querySelector(
			`[aria-label="${word('NIMBLE.effectSheet.escape.dcLabel')}"]`,
		) as HTMLInputElement;

	it('No DC clears the DC and turns on an Escape with no DC', async () => {
		const effect = makeEffect([]);
		effect.system = { ...effect.system, escape: { dc: '13', saves: ['strength'] } };
		const { container } = renderTab(effect);

		const toggle = noDcButton(container);
		expect(toggle.getAttribute('aria-pressed')).toBe('false');
		expect(toggle.getAttribute('aria-label')).toBe(word('NIMBLE.effectSheet.escape.noDcLabel'));
		await fireEvent.click(toggle);

		expect(effect.update).toHaveBeenCalledWith({
			'system.escape.noDc': true,
			'system.escape.dc': '',
		});
	});

	it('with No DC on, the DC field is blank and cannot be typed in', () => {
		const effect = makeEffect([]);
		effect.system = {
			...effect.system,
			escape: { dc: '', noDc: true, saves: ['strength'] } as never,
		};
		const { container } = renderTab(effect);

		expect(noDcButton(container).getAttribute('aria-pressed')).toBe('true');
		expect(dcField(container).disabled).toBe(true);
		expect(dcField(container).value).toBe('');
	});

	it('a DC left blank keeps No DC as it is', async () => {
		const effect = makeEffect([]);
		const { container } = renderTab(effect);

		await fireEvent.change(dcField(container), { target: { value: ' ' } });

		expect(effect.update).toHaveBeenCalledWith({ 'system.escape.dc': '' });
	});

	function skillButton(container: HTMLElement, skill: string) {
		const group = container.querySelector(
			`[aria-label="${word('NIMBLE.effectSheet.escape.skillsLabel')}"]`,
		) as HTMLElement;
		const label = word(`NIMBLE.skills.${skill}`);
		return [...group.querySelectorAll('button')].find(
			(button) => button.textContent?.trim() === label,
		) as HTMLButtonElement;
	}

	it('shows the ten skills, and turns one on in the order of the skills', async () => {
		const effect = makeEffect([]);
		effect.system = {
			...effect.system,
			escape: { dc: '12', saves: ['strength'], skills: ['stealth'] } as never,
		};
		const { container } = renderTab(effect);

		const group = container.querySelector(
			`[aria-label="${word('NIMBLE.effectSheet.escape.skillsLabel')}"]`,
		) as HTMLElement;
		expect(group.querySelectorAll('button')).toHaveLength(10);
		expect(skillButton(container, 'stealth').getAttribute('aria-pressed')).toBe('true');
		await fireEvent.click(skillButton(container, 'finesse'));

		expect(effect.update).toHaveBeenLastCalledWith({
			'system.escape.skills': ['finesse', 'stealth'],
		});
	});

	it('a skill that is on lets the last save go off, and the last skill stays on', async () => {
		const effect = makeEffect([]);
		effect.system = {
			...effect.system,
			escape: { dc: '12', saves: ['will'], skills: ['finesse'] } as never,
		};
		const { container } = renderTab(effect);

		await fireEvent.click(saveButton(container, 'will'));
		expect(effect.update).toHaveBeenLastCalledWith({ 'system.escape.saves': [] });

		effect.update.mockClear();
		effect.system = {
			...effect.system,
			escape: { dc: '12', saves: [], skills: ['finesse'] } as never,
		};
		const again = renderTab(effect);
		await fireEvent.click(skillButton(again.container, 'finesse'));
		expect(effect.update).not.toHaveBeenCalled();
	});

	function saveButton(container: HTMLElement, save: string) {
		const group = container.querySelector(
			`[aria-label="${word('NIMBLE.effectSheet.escape.savesLabel')}"]`,
		) as HTMLElement;
		const label = word(`NIMBLE.effectSheet.escape.saves.${save}`);
		return [...group.querySelectorAll('button')].find(
			(button) => button.textContent?.trim() === label,
		) as HTMLButtonElement;
	}

	it('shows the saves that are on as pressed', () => {
		const { container } = renderTab(makeEffect([]));

		expect(saveButton(container, 'strength').getAttribute('aria-pressed')).toBe('true');
		expect(saveButton(container, 'dexterity').getAttribute('aria-pressed')).toBe('true');
		expect(saveButton(container, 'will').getAttribute('aria-pressed')).toBe('false');
	});

	it('turns a save on in the order of the saves, and turns a save off', async () => {
		const effect = makeEffect([]);
		const { container } = renderTab(effect);

		await fireEvent.click(saveButton(container, 'intelligence'));
		expect(effect.update).toHaveBeenLastCalledWith({
			'system.escape.saves': ['strength', 'dexterity', 'intelligence'],
		});

		await fireEvent.click(saveButton(container, 'strength'));
		expect(effect.update).toHaveBeenLastCalledWith({ 'system.escape.saves': ['dexterity'] });
	});

	it('keeps the last save that is on', async () => {
		const effect = makeEffect([]);
		effect.system = { ...effect.system, escape: { dc: '10', saves: ['will'] } };
		const { container } = renderTab(effect);

		await fireEvent.click(saveButton(container, 'will'));

		expect(effect.update).not.toHaveBeenCalled();
	});
});
