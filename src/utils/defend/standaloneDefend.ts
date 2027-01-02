import { giveBack } from '../cost/costLedger.js';
import localize from '../localize.js';
import { getTargetedTokens } from '../tokens/targeting.js';
import { dealDefendOptionAttack } from './defendOptionAttack.js';
import { defendChoiceText, defendOptionsOf, payDefendOption } from './defendOptions.js';

const TEXT = 'NIMBLE.chat.defend';

/** Without an incoming attack card, only offer outcomes we can resolve on their own. */
export async function standaloneDefend(
	actor: Actor.Implementation,
	spend: () => Promise<boolean>,
): Promise<{ defendLabel?: string; defendNote?: string; armorValue?: null } | null> {
	const options = defendOptionsOf(actor, { system: {} }, 'withDefend').flatMap((pick) => {
		const detail = defendChoiceText(actor, pick.rule);
		return detail ? [{ ...pick, detail }] : [];
	});
	if (!options.length) return (await spend()) ? {} : null;
	const normal = localize(`${TEXT}.normalDefend`);
	const normalEffect = localize(`${TEXT}.normalEffect`, {
		armor: String(foundry.utils.getProperty(actor, 'system.attributes.armor.value') ?? 0),
	});
	const content = [{ label: normal, detail: normalEffect }, ...options]
		.map(
			({ label, detail }) =>
				`<p><strong>${foundry.utils.escapeHTML(label)}</strong><br>${foundry.utils.escapeHTML(detail)}</p>`,
		)
		.join('');
	const choice = (await foundry.applications.api.DialogV2.wait({
		window: { title: localize(`${TEXT}.chooseDefense`) },
		content,
		buttons: [
			{
				action: 'normal',
				label: normal,
				default: true,
				callback: () => 'normal',
			},
			...options.map((pick, index) => ({
				action: `option-${index}`,
				label: foundry.utils.escapeHTML(localize(`${TEXT}.useDefense`, { label: pick.label })),
				callback: () => pick.key,
			})),
		],
		rejectClose: false,
		modal: true,
	} as never)) as unknown;
	if (choice === 'normal') return (await spend()) ? {} : null;
	const pick = options.find((option) => option.key === choice);
	if (!pick) return null;
	const paid = await payDefendOption(actor, pick);
	if (!paid) return null;
	let used = false;
	try {
		used = await spend();
	} finally {
		if (!used && paid.cost && paid.paid)
			await giveBack(actor as never, { cost: paid.cost, paid: paid.paid });
	}
	if (!used) return null;
	const { rule, label } = pick;
	const formula = rule.attackOffer();
	if (formula) {
		const targets = getTargetedTokens(actor.id ?? '');
		await dealDefendOptionAttack({
			actor,
			formula,
			name: label,
			image: rule.parentDocument.img || '',
			targetUuid: targets.length === 1 ? targets[0].document.uuid : null,
		});
	}
	if (rule.outcome !== 'miss') return { defendLabel: label };
	return { armorValue: null, defendLabel: label, defendNote: pick.detail };
}
