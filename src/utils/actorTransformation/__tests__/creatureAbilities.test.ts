import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	type StandInCreature,
	type StandInItem,
	standInCreature,
} from '../../../../tests/fixtures/actorTransformation.js';
import { actorTransformIdOf } from '../actorTransformPart.js';
import { currentActorTransform } from '../currentActorTransform.js';
import { endActorTransformation, repairActorTransformation } from '../endActorTransformation.js';
import { rulesThatRun } from '../rulesThatRun.js';
import { startActorTransformation } from '../startActorTransformation.js';
import { ACTOR_TRANSFORM_ENDED_REASON, unusableReason } from '../unusableReason.js';

interface AbilityData {
	parentItemId?: string;
	cost?: { type: string; quantity: number };
}

/** A monster ability as a creature stores it. */
function ability(id: string, name: string, subtype: string, data: AbilityData = {}) {
	return {
		_id: id,
		name,
		type: 'monsterFeature',
		system: {
			subtype,
			parentItemId: data.parentItemId ?? '',
			activation: {
				cost: { details: '', isReaction: false, ...(data.cost ?? { type: 'none', quantity: 1 }) },
			},
		},
		effects: [],
		flags: {},
	};
}

/** A Worg with one of each kind of ability, an Action with a cost of its own, and an object. */
function worg() {
	return standInCreature({
		name: 'Worg',
		type: 'npc',
		system: { attributes: { armor: 'medium' } },
		items: [
			ability('worgFrenzy', 'Frenzy', 'feature'),
			ability('worgSequence', 'Attack Sequence', 'attackSequence'),
			ability('worgRavage', 'Ravage', 'action', { parentItemId: 'worgSequence' }),
			ability('worgHowl', 'Howl', 'action', { cost: { type: 'action', quantity: 2 } }),
			ability('worgBlood', 'Blood Frenzy', 'bloodied'),
			ability('worgLast', 'Last Howl', 'lastStand'),
			{ _id: 'worgCollar', name: 'Collar', type: 'object', system: {}, effects: [], flags: {} },
		],
	});
}

type ActorTransformItem = StandInItem & {
	flags?: Record<string, Record<string, unknown> | undefined>;
	system: { subtype: string; parentItemId: string; activation: { cost: object } };
};

/** The items that the actor has from its Form. */
function actorTransformItems(actor: StandInCreature): ActorTransformItem[] {
	const formId = currentActorTransform(actor)?.effectId;
	return (actor.items as ActorTransformItem[]).filter(
		(item) => !!formId && actorTransformIdOf(item) === formId,
	);
}

const namesOf = (items: { name: string }[]) => items.map(({ name }) => name);

describe("the creature's abilities", () => {
	it("gives the creature's Features and Actions, with the attack sequence, by default", async () => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, { creature: worg() });

		expect(namesOf(actorTransformItems(tessa))).toEqual([
			'Frenzy',
			'Attack Sequence',
			'Ravage',
			'Howl',
		]);
	});

	it('gives Bloodied and Last Stand abilities only when they are ticked', async () => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, {
			creature: worg(),
			abilities: { features: false, actions: false, bloodied: true, lastStand: true },
		});

		expect(namesOf(actorTransformItems(tessa))).toEqual(['Blood Frenzy', 'Last Howl']);
	});

	it('gives copies with new ids, and an action keeps its link to the copy of its attack sequence', async () => {
		const tessa = standInCreature();
		const creature = worg();

		await startActorTransformation(tessa, { creature });

		const copies = actorTransformItems(tessa);
		const sequence = copies.find((item) => item.name === 'Attack Sequence');
		const ravage = copies.find((item) => item.name === 'Ravage');
		expect(copies.map((item) => item.id)).not.toContain('worgSequence');
		expect(ravage?.system.parentItemId).toBe(sequence?.id);
		expect(creature.source.items).toHaveLength(7);
	});

	it('keeps the link of an always-on effect to its own copy', async () => {
		const tessa = standInCreature();
		const thickHide = {
			...ability('worgHide', 'Thick Hide', 'feature'),
			effects: [{ _id: 'hideEffect', name: 'Thick Hide', origin: 'Actor.Worg.Item.worgHide' }],
		};

		await startActorTransformation(tessa, {
			creature: standInCreature({
				name: 'Worg',
				type: 'npc',
				system: { attributes: { armor: 'medium' } },
				items: [thickHide],
			}),
		});

		const [copy] = actorTransformItems(tessa) as (ActorTransformItem & {
			effects: { origin: string }[];
		})[];
		expect(copy?.effects.map(({ origin }) => origin)).toEqual([`Actor.Tessa.Item.${copy?.id}`]);
	});

	it("links an effect to the copy of another of the creature's abilities", async () => {
		const tessa = standInCreature();
		const howl = {
			...ability('worgHowl', 'Howl', 'action'),
			effects: [{ _id: 'howlEffect', name: 'Pack', origin: 'Actor.Worg.Item.worgFrenzy' }],
		};

		await startActorTransformation(tessa, {
			creature: standInCreature({
				name: 'Worg',
				type: 'npc',
				system: { attributes: { armor: 'medium' } },
				items: [ability('worgFrenzy', 'Frenzy', 'feature'), howl],
			}),
		});

		const copies = actorTransformItems(tessa) as (ActorTransformItem & {
			effects: { origin: string }[];
		})[];
		const frenzy = copies.find((item) => item.name === 'Frenzy');
		const copy = copies.find((item) => item.name === 'Howl');
		expect(copy?.effects.map(({ origin }) => origin)).toEqual([`Actor.Tessa.Item.${frenzy?.id}`]);
	});

	it('gives a hero an action cost for each Action with no cost, and an Action keeps a cost of its own', async () => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, { creature: worg(), abilities: { actionCost: 2 } });

		const costs = Object.fromEntries(
			actorTransformItems(tessa).map((item) => [item.name, item.system.activation.cost]),
		);
		expect(costs).toMatchObject({
			Frenzy: { type: 'none' },
			'Attack Sequence': { type: 'none' },
			Ravage: { type: 'action', quantity: 2 },
			Howl: { type: 'action', quantity: 2 },
		});
	});

	it('gives a monster the Actions with the costs of the creature', async () => {
		const wolf = standInCreature({ name: 'Wolf', type: 'npc' });

		await startActorTransformation(wolf, { creature: worg() });

		const ravage = actorTransformItems(wolf).find((item) => item.name === 'Ravage');
		expect(ravage?.system.activation.cost).toMatchObject({ type: 'none' });
	});

	it('gives no abilities when the creature is a hero', async () => {
		const tessa = standInCreature();
		const hero = standInCreature({ name: 'Bram', items: [ability('bramBite', 'Bite', 'action')] });

		await startActorTransformation(tessa, { creature: hero });

		expect(actorTransformItems(tessa)).toEqual([]);
	});

	it('takes the abilities away at the end, and the actor keeps its own items', async () => {
		const tessa = standInCreature();
		await tessa.createEmbeddedDocuments('Item', [{ name: 'Rope' }]);
		await startActorTransformation(tessa, { creature: worg() });

		await endActorTransformation(tessa);

		expect(namesOf(tessa.items)).toEqual(['Rope']);
	});

	it('leaves abilities that do nothing when an end stops after the effect, and the repair removes them', async () => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: worg() });
		const remove = tessa.deleteEmbeddedDocuments;
		tessa.deleteEmbeddedDocuments = async (type, ids) => {
			if (type === 'Item') throw new Error('The connection is lost.');
			return remove(type, ids);
		};

		await expect(endActorTransformation(tessa)).rejects.toThrow('connection');

		const left = tessa.items as ActorTransformItem[];
		expect(namesOf(left)).toEqual(['Frenzy', 'Attack Sequence', 'Ravage', 'Howl']);
		for (const item of left) {
			expect(unusableReason(tessa, item)).toBe(ACTOR_TRANSFORM_ENDED_REASON);
			expect(rulesThatRun(tessa, item, [{ type: 'speedBonus' }])).toEqual([]);
		}

		tessa.deleteEmbeddedDocuments = remove;
		await repairActorTransformation(tessa);

		expect(tessa.items).toEqual([]);
	});

	it('stores which abilities the Form gives', async () => {
		const tessa = standInCreature();

		await startActorTransformation(tessa, { creature: worg(), abilities: { bloodied: true } });

		const [effect] = tessa.effects as { system: { form: { abilities: object } } }[];
		expect(effect?.system.form.abilities).toEqual({
			features: true,
			actions: true,
			bloodied: true,
			lastStand: false,
			actionCost: 1,
		});
	});
});

it('links each copy to the Form by the id of its effect', async () => {
	const tessa = standInCreature();

	await startActorTransformation(tessa, { creature: worg() });

	const formId = currentActorTransform(tessa)?.effectId;
	expect(
		tessa.items.map((item) => (item.flags as Record<string, Record<string, unknown>>)[SYSTEM_ID]),
	).toEqual(Array(4).fill({ form: formId }));
});
