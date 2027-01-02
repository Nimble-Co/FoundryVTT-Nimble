import { giveBack } from '../cost/costLedger.js';
import localize from '../localize.js';
import { getTargetedTokens } from '../tokens/targeting.js';
import { dealDefendOptionAttack } from './defendOptionAttack.js';
import { defendOptionsOf, payDefendOption } from './defendOptions.js';

const TEXT = 'NIMBLE.chat.defend';

/** Without an incoming attack card, only offer outcomes we can resolve on their own. */
export async function standaloneDefend(
	actor: Actor.Implementation,
	spend: () => Promise<boolean>,
): Promise<{ defendNote?: string; armorValue?: null } | null> {
	const options = defendOptionsOf(actor, { system: {} }, 'withDefend').filter(
		({ rule }) =>
			!rule.withInterpose &&
			!rule.useItem &&
			!rule.useReroll &&
			!rule.attackerEffectId &&
			!rule.wholeRound &&
			!rule.armorBonus &&
			(rule.outcome === 'miss' || (rule.outcome === 'none' && rule.attackOffer())),
	);
	if (!options.length) return (await spend()) ? {} : null;
	const content = options
		.map(({ label, rule }) => {
			const result =
				rule.outcome === 'miss'
					? localize(`${TEXT}.standaloneMiss`, { label, reminder: rule.reminder })
					: localize(`${TEXT}.standaloneAttack`, {
							label,
							formula: Roll.replaceFormulaData(rule.attackOffer() ?? '', actor.getRollData()),
						});
			return `<p>${foundry.utils.escapeHTML(result)}</p>`;
		})
		.join('');
	const choice = (await foundry.applications.api.DialogV2.wait({
		window: { title: localize(`${TEXT}.whenYouDefend`) },
		content,
		buttons: [
			{
				action: 'normal',
				label: localize(`${TEXT}.normalDefend`),
				default: true,
				callback: () => 'normal',
			},
			...options.map((pick, index) => ({
				action: `option-${index}`,
				label: foundry.utils.escapeHTML(pick.label),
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
	if (rule.outcome !== 'miss') return {};
	return {
		armorValue: null,
		defendNote: localize(`${TEXT}.standaloneMiss`, { label, reminder: rule.reminder }),
	};
}
