import { render, screen } from '@testing-library/svelte';
import { SYSTEM_ID } from '#system';
import { cardToken } from '../../../../tests/fixtures/cardToken.js';
import { openDoneLines } from '../../../../tests/fixtures/openDoneLines.js';
import AssessActionCard from '../AssessActionCard.svelte';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

function createMessage(system: Record<string, unknown> = {}) {
	const message = {
		id: 'assess-1',
		type: 'assessAction',
		timestamp: 0,
		author: { color: '#336699' },
		system: {
			actorName: 'Pip',
			actorType: 'character',
			permissions: 0,
			rollMode: 0,
			skillKey: 'insight',
			dc: 12,
			isSuccess: true,
			optionTitle: 'Assess',
			resultMessage: '',
			target: null,
			targetName: null,
			primaryDieChange: null,
			...system,
		},
		rolls: [{ total: 1, dice: [], terms: [{ faces: 20, results: [{ result: 3, active: true }] }] }],
		flags: {} as Record<string, unknown>,
		reactive: null as unknown,
		delete: vi.fn(),
	};
	message.reactive = message;
	return message;
}

const resultLine = () =>
	document.querySelector('.nimble-result-line__text')?.textContent?.replace(/\s+/g, ' ').trim();

let previous: Record<string, unknown>;

beforeEach(() => {
	previous = { timeSince: globals.foundry.utils.timeSince, settings: globals.game.settings };
	globals.foundry.utils.timeSince = () => 'now';
	globals.game.settings = { get: () => false };
});

afterEach(() => {
	globals.foundry.utils.timeSince = previous.timeSince;
	globals.game.settings = previous.settings;
});

describe('the Assess card', () => {
	it('names the feature whose natural 20 made the Assess succeed', () => {
		render(AssessActionCard, {
			props: { messageDocument: createMessage({ countsAsNat20Feature: 'Bumblewise' }) as never },
		});

		expect(resultLine()).toBe('Counts as a Natural 20 with Bumblewise');
	});

	it('shows the lines of its Events strip', () => {
		const message = createMessage();
		message.flags = {
			[SYSTEM_ID]: {
				events: [
					{
						id: 'used-up',
						kind: 'poolGain',
						icon: 'fa-solid fa-dice-d6',
						text: { key: 'NIMBLE.lastsUntil.chat.heading.rest', data: { name: 'Pip' } },
						at: 1,
					},
				],
			},
		};
		// A line that names no creature shows only to a GM.
		const user = (globalThis as unknown as { game: { user: { isGM?: boolean } } }).game.user;
		const wasGM = user.isGM;
		user.isGM = true;
		render(AssessActionCard, { props: { messageDocument: message as never } });

		openDoneLines();
		const strip = screen.getByRole('region', { name: 'Events' });
		expect(strip).toHaveTextContent('Pip rested');
		user.isGM = wasGM;
	});

	it('keeps the own image of a target that transforms after the Assess', async () => {
		const target = 'Scene.s1.Token.t1';
		const own = { actorName: 'Tessa', name: 'Tessa', img: 'tessa.webp' };
		const owl = { actorName: 'Owl', name: 'Owl', img: 'owl.webp' };
		const fromUuid = globals.fromUuid;
		globals.fromUuid = async () => cardToken(target, own, owl);
		try {
			const messageDocument = createMessage({ target, targetName: 'Tessa' }) as never;
			render(AssessActionCard, { props: { messageDocument } });

			expect(await screen.findByAltText('Tessa')).toHaveAttribute('src', 'tessa.webp');
		} finally {
			globals.fromUuid = fromUuid;
		}
	});

	it('shows no such line on a card posted before the field', () => {
		render(AssessActionCard, { props: { messageDocument: createMessage() as never } });

		expect(resultLine()).toBeUndefined();
	});
});
