import { hitDiceWoundHealOf } from '#utils/actor/hitDiceWoundHeal.js';
import { hitDiceUpdate, spendHitDice } from '#utils/actor/temporaryHitDice.js';
import { askWoundsToHeal } from '#view/dialogs/woundsChoiceDialog.js';

/** HP that a rule adds once to the heal, such as Song of Rest. */
interface HitDiceHealBonus {
	label: string;
	/** The name of the creature that gave it. */
	source: string | null;
	amount: number;
}

interface HitDiceHealRequest {
	spent: Readonly<Record<string, number>>;
	rolls: readonly Pick<Roll, 'total'>[];
	/** Off: the dice are spent and the HP does not change. */
	applyToHP: boolean;
	/** Added once when 1 or more dice are spent. */
	bonuses?: readonly HitDiceHealBonus[];
	/** The flat part of the rolls, such as STR for each die. The Wounds choice shows it. */
	modifier?: number;
	/** Each die gave its maximum. The Wounds choice shows the values in place of the dice. */
	maximized?: boolean;
}

interface HitDiceHeal {
	/** The sum of the rolls. A roll below 0 counts as 0. */
	rolled: number;
	/** The bonuses that were added: none when no die was spent or the HP does not change. */
	bonuses: HitDiceHealBonus[];
	/** The HP the hero got, after the max HP limit. */
	healed: number;
	/** The Wounds the player healed in place of HP. */
	woundsHealed: number;
}

/** The parts of the heal as the Wounds choice shows them, such as "3d12 + 6, Song of Rest +3". */
function healParts(
	{ spent, modifier = 0, maximized = false }: HitDiceHealRequest,
	bonuses: readonly HitDiceHealBonus[],
): string {
	const dice = Object.entries(spent)
		.filter(([, count]) => count > 0)
		.sort(([a], [b]) => Number(b) - Number(a))
		.map(([size, count]) => (maximized ? `${count * Number(size)}` : `${count}d${size}`))
		.join(' + ');
	const roll = modifier ? `${dice} ${modifier > 0 ? '+' : '-'} ${Math.abs(modifier)}` : dice;
	return [roll, ...bonuses.map((bonus) => `${bonus.label} +${bonus.amount}`)].join(', ');
}

/**
 * Spends the dice (temporary dice first), then heals once with the sum of all the rolls and the
 * bonuses. A hero with a Hit Dice Heal Wounds rule chooses first how many Wounds the HP heals.
 */
async function healWithHitDice(
	actor: NimbleCharacterInterface,
	request: HitDiceHealRequest,
): Promise<HitDiceHeal> {
	const { spent, rolls, applyToHP, bonuses = [] } = request;
	const spend: Record<string, number> = {};
	for (const [size, count] of Object.entries(spent)) {
		if (count < 1) continue;
		const stored = actor.system.attributes.hitDice[size] ?? {};
		Object.assign(spend, hitDiceUpdate(size, spendHitDice(stored, count)));
	}
	const spentAny = Object.keys(spend).length > 0;
	if (spentAny) await actor.update(spend);

	const rolled = rolls.reduce((sum, roll) => sum + Math.max(roll.total ?? 0, 0), 0);
	const added = spentAny && applyToHP ? bonuses.filter((bonus) => bonus.amount > 0) : [];
	const total = added.reduce((sum, bonus) => sum + bonus.amount, rolled);
	if (!applyToHP || total < 1) return { rolled, bonuses: added, healed: 0, woundsHealed: 0 };

	const rule = hitDiceWoundHealOf(actor as { rules?: unknown });
	const chosen = rule
		? await askWoundsToHeal({
				actorName: actor.name ?? '',
				rule,
				total,
				parts: healParts(request, added),
				wounds: actor.system.attributes.wounds.value,
			})
		: 0;

	// The HP and the Wounds can change while the window is open.
	const { hp, wounds } = actor.system.attributes;
	const before = hp.value;
	const woundsHealed = Math.min(chosen, Math.max(Math.floor(wounds.value), 0));

	if (rule && woundsHealed > 0) {
		const changes: Record<string, number> = {
			'system.attributes.wounds.value': wounds.value - woundsHealed,
		};
		const next = Math.min(before + total - woundsHealed * rule.hpPerWound, hp.max);
		if (next > before) changes['system.attributes.hp.value'] = next;
		await actor.update(changes);
	} else {
		await actor.applyHealing(total);
	}

	return {
		rolled,
		bonuses: added,
		healed: Math.max(actor.system.attributes.hp.value - before, 0),
		woundsHealed,
	};
}

export type { HitDiceHeal, HitDiceHealBonus, HitDiceHealRequest };
export { healWithHitDice };
