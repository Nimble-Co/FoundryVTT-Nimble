import localize from '#utils/localize.js';
import { keptD20 } from '#utils/reroll/checkRollOfCard.js';
import { checkResult } from '#utils/rolls/checkResult.js';
import toMessageMode from '#utils/rolls/toMessageMode.js';

/** A rolled Arcana check before a cast from an item (a scroll, a wand), before it is posted. */
export interface ArcanaCastCheck {
	roll: { total?: number | null; terms?: unknown[] };
	visibilityMode: string | undefined;
}

type SkillCheckRoller = Actor & {
	rollSkillCheck?: (
		skillKey: 'arcana',
		options?: Record<string, unknown>,
	) => Promise<{
		roll: ArcanaCastCheck['roll'] | null;
		rollData: { visibilityMode?: string } | null;
	}>;
};

/**
 * Holds until Dice So Nice has finished throwing the dice for a message.
 *
 * Creating the message only starts the animation, so without this the next prompt opens over dice
 * that are still rolling and gives away the result. DSN's own API resolves right away when the
 * module is absent, disabled, or configured to show chat messages immediately.
 */
async function waitForDiceAnimation(messageId: string | undefined): Promise<void> {
	if (!messageId) return;

	const { dice3d } = game as {
		dice3d?: { waitFor3DAnimationByMessageID?: (id: string) => Promise<unknown> };
	};

	await dice3d?.waitFor3DAnimationByMessageID?.(messageId);
}

/**
 * Rolls the Arcana check through the normal skill check window, so the player can add situational
 * modifiers. Null when the player closes the window: the use is not made. The result is shown only
 * by `postArcanaCastCheck`.
 *
 * An actor that cannot roll a skill check throws, so it cannot skip the check. Only a character
 * rolls skill checks, and only a character carries these items.
 */
export async function rollArcanaCastCheck(
	actor: Actor | null | undefined,
	{ checkHint }: { checkHint: string },
): Promise<ArcanaCastCheck | null> {
	const roller = actor as SkillCheckRoller | null | undefined;
	if (!roller?.rollSkillCheck) {
		throw new Error(
			`Nimble | ${roller?.type ?? 'An actor with no type'} cannot roll the Arcana check of a cast from an item.`,
		);
	}

	const { roll, rollData } = await roller.rollSkillCheck('arcana', { checkHint });
	return roll ? { roll, visibilityMode: rollData?.visibilityMode } : null;
}

/** Posts the Arcana check with its outcome line. Gives whether it passed, and the card. */
export async function postArcanaCastCheck(
	actor: Actor | null | undefined,
	{ roll, visibilityMode }: ArcanaCastCheck,
	{
		dc,
		itemName,
		passed,
		failed,
		flags,
	}: { dc: number; itemName: string; passed: string; failed: string; flags?: object },
): Promise<{ passed: boolean; card: ChatMessage | null }> {
	const succeeded =
		checkResult({
			kind: 'skillCheck',
			total: roll.total ?? 0,
			keptD20: keptD20(roll.terms ?? []),
			dc,
		}) === 'succeeded';

	const outcome = succeeded ? passed : failed;
	// A card with a roll shows the roll in place of its content, so the outcome is in the flavor too.
	const chatData = {
		speaker: ChatMessage.getSpeaker({ actor }),
		flavor: localize('NIMBLE.arcanaCastCheck.flavor', { item: itemName, outcome }),
		rolls: [roll as object as Roll],
		content: outcome,
		...(flags ? { flags } : {}),
	} as ChatMessage.CreateData;

	// A GM who hid the roll hid its outcome too, so the outcome line follows the roll's own mode.
	ChatMessage.applyMode(chatData, toMessageMode(visibilityMode));

	const card = (await ChatMessage.create(chatData)) ?? null;

	await waitForDiceAnimation(card?.id ?? undefined);

	return { passed: succeeded, card };
}
