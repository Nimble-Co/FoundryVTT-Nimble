import type { HitDiceWoundHeal } from '#utils/actor/hitDiceWoundHeal.js';
import localize from '#utils/localize.js';

interface WoundsQuestion {
	actorName: string;
	rule: HitDiceWoundHeal;
	/** The HP of the heal: the full roll and the HP that rules add once. */
	total: number;
	/** What makes the total, such as "3d12 + 6, Song of Rest +3". */
	parts: string;
	wounds: number;
}

const WORDS = 'NIMBLE.hitDiceWounds';

/**
 * Asks how many Wounds to heal in place of HP. 0 for "No Wounds" and for a closed window: the roll is
 * made. No window when the HP or the Wounds allow no Wound.
 */
async function askWoundsToHeal({
	actorName,
	rule,
	total,
	parts,
	wounds,
}: WoundsQuestion): Promise<number> {
	const hpPerWound = rule.hpPerWound;
	const most = Math.min(Math.floor(total / hpPerWound), Math.floor(wounds));
	if (most < 1) return 0;

	const counts = Array.from({ length: most }, (_, index) => index + 1);
	const woundButtons = counts.map((count) => {
		const heal =
			count === 1
				? localize(`${WORDS}.healOneWound`)
				: localize(`${WORDS}.healWounds`, { count: String(count) });
		const left = total - count * hpPerWound;
		return {
			action: `wounds-${count}`,
			// DialogV2 sets the label as innerText, so the line break shows.
			label: left > 0 ? `${heal}\n${localize(`${WORDS}.andHp`, { hp: String(left) })}` : heal,
			class: 'nimble-wounds-choice__wounds',
		};
	});
	const ruleText =
		wounds === 1
			? localize(`${WORDS}.ruleOneWound`, { hp: String(hpPerWound) })
			: localize(`${WORDS}.ruleWounds`, { hp: String(hpPerWound), wounds: String(wounds) });
	const healText = localize(`${WORDS}.heal`, {
		total: String(total),
		parts: foundry.utils.escapeHTML(parts),
	});

	const chosen = await foundry.applications.api.DialogV2.wait({
		window: { title: `${actorName}: ${rule.label}`, icon: 'fa-solid fa-mountain' },
		classes: ['nimble-wounds-choice'],
		position: { width: 400 },
		content: `<p>${healText}</p><p class="nimble-wounds-choice__rule">${ruleText}</p>`,
		buttons: [
			...woundButtons,
			{
				action: 'none',
				label: localize(`${WORDS}.none`, { hp: String(total) }),
				icon: 'fa-solid fa-heart',
				class: 'nimble-wounds-choice__none',
				default: true,
			},
		],
		rejectClose: false,
	} as never);

	return counts.find((count) => chosen === `wounds-${count}`) ?? 0;
}

export { askWoundsToHeal };
