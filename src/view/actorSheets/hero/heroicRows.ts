import type { SkillKeyType } from '#types/skillKey.js';
import { ASSESS_DC, assessOptions } from '#utils/assessOptions.js';
import { cannotUseReason } from '#utils/heroicActions/cannotUse.js';
import {
	BUILT_IN_HEROIC_ACTIONS,
	BUILT_IN_HEROIC_REACTIONS,
	type BuiltInHeroicReaction,
} from '#utils/incomingReactions/heroicActions.js';
import { signedNumber } from '#utils/signedNumber.ts';
import { firstSentence, plainText } from '../shared/plainText.ts';
import { byName } from '../shared/rowOrder.ts';
import type { ItemLike } from '../shared/sheetSource.ts';
import type { SheetReactionId } from './heroIntent.ts';
import {
	actionCost,
	actionWords,
	type HeroChoiceOption,
	type HeroRowView,
	isEquipped,
	isMeleeWeapon,
	isWeapon,
	perWord,
} from './heroRows.ts';
import type { HeroActorLike, HeroSheetContext } from './heroSource.ts';
import { shownMovementTypes } from './heroSpeed.ts';

const SHARED = 'NIMBLE.actorSheet.shared';
const ACTIONS = 'NIMBLE.actorSheet.hero.actions';
const HEROIC = 'NIMBLE.ui.heroicActions';

/** The row id of a built-in heroic action, as `reveal()` and the macro deep link use it. */
export const heroicRowId = (actionId: string) => `heroic-${actionId}`;

function builtIn(actionId: string) {
	const found = BUILT_IN_HEROIC_ACTIONS.find((entry) => entry.actionId === actionId);
	if (!found) throw new Error(`No built-in heroic action ${actionId}`);
	return found;
}

function heroicRow(
	actionId: string,
	actionType: 'action' | 'reaction',
	context: HeroSheetContext,
	parts: Pick<HeroRowView, 'name' | 'icon' | 'use' | 'description'> & Partial<HeroRowView>,
): HeroRowView {
	return {
		id: heroicRowId(actionId),
		cost: actionCost(1, context),
		facts: [[context.localize(`${SHARED}.facts.cost`), actionWords(1, context)]],
		choice: null,
		edit: null,
		drag: { kind: 'heroicAction', actionId, actionType, name: parts.name },
		fields: [],
		...parts,
	};
}

export function unarmedStrikeRow(actor: HeroActorLike, context: HeroSheetContext): HeroRowView {
	const { localize, format } = context;
	const definition = builtIn('unarmedStrike');
	const name = localize(definition.labelKey);
	const reach = format(`${SHARED}.reach`, { distance: '1' });
	return heroicRow('unarmedStrike', 'action', context, {
		unusable: actor.form?.unarmedStrikeUnusable || undefined,
		name,
		icon: definition.icon,
		summary: [context.unarmedDamage, reach].join(', '),
		description: localize(definition.descriptionKey),
		facts: [
			[localize(`${SHARED}.facts.cost`), actionWords(1, context)],
			[localize(`${SHARED}.facts.range`), reach],
			[localize(`${SHARED}.facts.damage`), context.unarmedDamage],
		],
		use: {
			kind: 'act',
			label: format('NIMBLE.actorSheet.parts.row.use', { name }),
			intent: { kind: 'unarmedStrike' },
		},
	});
}

/** "Speed 7, Fly 10": walking first, then each other Speed the hero has. */
function speedsLine(actor: HeroActorLike, { format }: HeroSheetContext): string {
	const { movement } = actor.system.attributes;
	return shownMovementTypes(actor)
		.map((type) =>
			format(type === 'walk' ? `${ACTIONS}.speed` : `${ACTIONS}.otherSpeed.${type}`, {
				speed: String(movement[type] ?? 0),
			}),
		)
		.join(', ');
}

export function moveRow(actor: HeroActorLike, context: HeroSheetContext): HeroRowView {
	const { localize, format } = context;
	const definition = builtIn('move');
	const name = localize(definition.labelKey);
	return heroicRow('move', 'action', context, {
		name,
		icon: definition.icon,
		summary: speedsLine(actor, context),
		description: plainText(localize(`${HEROIC}.move.panelDescription`)),
		use: {
			kind: 'act',
			label: format('NIMBLE.actorSheet.parts.row.use', { name }),
			intent: { kind: 'move' },
		},
	});
}

export function assessRow(actor: HeroActorLike, context: HeroSheetContext): HeroRowView {
	const { localize, format } = context;
	const definition = builtIn('assess');
	const name = localize(definition.labelKey);
	const skills = byName(
		Object.entries(actor.system.skills).map(([key, skill]) => ({
			key: key as SkillKeyType,
			name: localize(`NIMBLE.skills.${key}`),
			mod: signedNumber(skill.mod),
		})),
	);
	return heroicRow('assess', 'action', context, {
		name,
		icon: definition.icon,
		summary: format(`${ACTIONS}.assessSummary`, { dc: String(ASSESS_DC) }),
		description: localize(definition.descriptionKey),
		use: { kind: 'choose', label: format(`${ACTIONS}.chooseUse`, { name }) },
		choice: {
			kind: 'twoStep',
			label: localize(`${ACTIONS}.chooseOne`),
			backLabel: localize(`${ACTIONS}.back`),
			options: assessOptions.map((option) => ({
				id: option.id,
				label: localize(option.titleKey),
				description: localize(option.descriptionKey),
				next: {
					label: localize(`${ACTIONS}.chooseSkill`),
					options: skills.map((skill) => ({
						label: `${skill.name} ${skill.mod}`,
						intent: { kind: 'assess', option: option.id, skill: skill.key },
					})),
				},
			})),
		},
	});
}

function targetLine(context: HeroSheetContext): string {
	const { targets } = context;
	if (!targets.length) return context.localize(`${ACTIONS}.noTarget`);
	if (targets.length === 1) return context.format(`${ACTIONS}.target`, { name: targets[0] });
	return context.format(`${ACTIONS}.targets`, { names: targets.join(', ') });
}

function reactionOptions(
	definition: BuiltInHeroicReaction,
	actor: HeroActorLike,
	context: HeroSheetContext,
): HeroChoiceOption[] {
	const { localize } = context;
	if (definition.reactionKey === 'opportunityAttack') {
		const weapons = byName(
			actor.items.filter(
				(item: ItemLike) =>
					!item.unusable && isWeapon(item) && isEquipped(item) && isMeleeWeapon(item),
			),
		);
		const unarmed: HeroChoiceOption = {
			label: localize(`${HEROIC}.unarmedStrike`),
			intent: { kind: 'opportunityAttack', weaponId: null },
		};
		return [
			...weapons.map(
				(weapon): HeroChoiceOption => ({
					label: weapon.name,
					intent: { kind: 'opportunityAttack', weaponId: weapon.id },
				}),
			),
			...(actor.form?.unarmedStrikeUnusable ? [] : [unarmed]),
		];
	}
	const reaction = definition.reactionKey as SheetReactionId;
	return [
		{
			label: localize(`${HEROIC}.reactions.${definition.actionId}.confirm`),
			intent: { kind: 'reaction', reaction },
		},
	];
}

function reactionRow(
	definition: BuiltInHeroicReaction,
	actor: HeroActorLike,
	context: HeroSheetContext,
): HeroRowView {
	const { localize, format } = context;
	const name = localize(definition.labelKey);
	const description = localize(definition.descriptionKey);
	const spent = context.combat?.reactionsSpent.includes(definition.reactionKey) ?? false;
	const round = perWord('round', context) ?? '';
	const opportunity = definition.reactionKey === 'opportunityAttack';
	const blocked = cannotUseReason(actor, [definition.reactionKey]);
	return heroicRow(definition.actionId, 'reaction', context, {
		name,
		icon: definition.icon,
		tag: spent ? localize(`${SHARED}.used`) : undefined,
		state: blocked ? 'out' : spent ? 'used' : undefined,
		summary:
			blocked ??
			(spent
				? format(`${SHARED}.reason.usedThis`, { per: round })
				: firstSentence(plainText(description), name)),
		description,
		cost: {
			...actionCost(1, context),
			uses: [{ left: spent ? 0 : 1, max: 1, per: round }],
		},
		facts: [
			[localize(`${SHARED}.facts.cost`), actionWords(1, context)],
			[
				localize(`${SHARED}.facts.uses`),
				format(`${SHARED}.usesBack`, { left: spent ? '0' : '1', max: '1', per: round }),
			],
		],
		use: blocked
			? { kind: 'blocked', label: `${name}. ${blocked}`, reason: blocked }
			: { kind: 'choose', label: format(`${ACTIONS}.chooseUse`, { name }) },
		choice: blocked
			? null
			: {
					kind: 'options',
					label: opportunity ? localize(`${HEROIC}.reactions.opportunity.selectWeapon`) : name,
					lines: [
						targetLine(context),
						...(opportunity ? [localize(`${HEROIC}.reactions.opportunity.disadvantage`)] : []),
					],
					options: reactionOptions(definition, actor, context),
				},
	});
}

/** Defend, Interpose, Opportunity Attack and Help. */
export function reactionRows(
	actor: HeroActorLike,
	context: HeroSheetContext,
	defendFacts: [string, string][] = [],
): HeroRowView[] {
	return BUILT_IN_HEROIC_REACTIONS.map((definition) => {
		const row = reactionRow(definition, actor, context);
		if (definition.reactionKey === 'defend') row.facts.push(...defendFacts);
		return row;
	});
}
