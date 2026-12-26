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

function healLabel(count: number, left: number): string {
	const heal =
		count === 1
			? localize(`${WORDS}.healOneWound`)
			: localize(`${WORDS}.healWounds`, { count: String(count) });
	return left > 0 ? `${heal}\n${localize(`${WORDS}.andHp`, { hp: String(left) })}` : heal;
}

function stepperHtml(most: number): string {
	const button = (step: string, icon: string, label: string) =>
		`<button type="button" class="nimble-wounds-choice__step" data-step="${step}" aria-label="${label}">${icon}</button>`;
	return `<div class="nimble-wounds-choice__picker">
	<span class="nimble-wounds-choice__label">
		<span class="nimble-wounds-choice__name">${localize(`${WORDS}.toHeal`)}</span>
		<span class="nimble-wounds-choice__hint">${localize(`${WORDS}.upTo`, { count: String(most) })}</span>
	</span>
	<span class="nimble-wounds-choice__controls">
		${button('down', '<i class="fa-solid fa-minus"></i>', localize(`${WORDS}.fewer`))}
		<output class="nimble-wounds-choice__count" name="wounds">${most}</output>
		${button('up', '<i class="fa-solid fa-plus"></i>', localize(`${WORDS}.more`))}
		${button('max', localize(`${WORDS}.max`), localize(`${WORDS}.max`))}
	</span>
</div>`;
}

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

	const ruleText =
		wounds === 1
			? localize(`${WORDS}.ruleOneWound`, { hp: String(hpPerWound) })
			: localize(`${WORDS}.ruleWounds`, { hp: String(hpPerWound), wounds: String(wounds) });
	const healText = localize(`${WORDS}.heal`, {
		total: String(total),
		parts: foundry.utils.escapeHTML(parts),
	});

	let count = most;
	const chosen = await foundry.applications.api.DialogV2.wait({
		window: { title: `${actorName}: ${rule.label}`, icon: 'fa-solid fa-mountain' },
		classes: ['nimble-wounds-choice'],
		position: { width: 400 },
		content: `<p>${healText}</p><p class="nimble-wounds-choice__rule">${ruleText}</p>${stepperHtml(most)}`,
		buttons: [
			{
				action: 'wounds',
				// DialogV2 sets the label as innerText, so the line break shows.
				label: healLabel(most, total - most * hpPerWound),
				class: 'nimble-wounds-choice__wounds',
				callback: () => count,
			},
			{
				action: 'none',
				label: localize(`${WORDS}.none`, { hp: String(total) }),
				icon: 'fa-solid fa-heart',
				class: 'nimble-wounds-choice__none',
				default: true,
				callback: () => 0,
			},
		],
		render: (_event: Event, dialog: { element: HTMLElement }) => {
			const root = dialog.element;
			const output = root.querySelector<HTMLOutputElement>('.nimble-wounds-choice__count');
			const heal = root.querySelector<HTMLElement>('[data-action="wounds"] span');
			const steps = [...root.querySelectorAll<HTMLButtonElement>('[data-step]')];
			const show = () => {
				if (output) output.value = String(count);
				if (heal) heal.innerText = healLabel(count, total - count * hpPerWound);
				for (const step of steps) {
					step.disabled = step.dataset.step === 'down' ? count <= 1 : count >= most;
				}
			};
			for (const step of steps) {
				step.addEventListener('click', () => {
					const next = { down: count - 1, up: count + 1, max: most }[step.dataset.step ?? ''];
					count = Math.min(Math.max(next ?? count, 1), most);
					show();
				});
			}
			show();
		},
		rejectClose: false,
	} as never);

	return typeof chosen === 'number' ? chosen : 0;
}

export { askWoundsToHeal };
