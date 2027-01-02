import type { NimbleCharacter } from '#documents/actor/character.js';
import { buildNcsGroupAttackChatData } from '#documents/combat/combatCommon.js';
import { buildMinionAttackRollEntry } from '#documents/combat/combatMinionAttacks.js';
import type {
	ActorWithActivateItem,
	ItemLike,
	MinionGroupAttackRollEntry,
} from '#documents/combat/combatTypes.js';
import { rollMinionDamage } from '#documents/combat/rollMinionDamage.js';
import { pendingCardLines } from '#utils/chat/cardEvents.js';
import { fireAttackEvents } from '#utils/lastsUntil/lastsUntilEvents.js';
import localize from '#utils/localize.ts';
import { grantTokenSummons } from '#utils/summons/grantTokenSummons.js';
import type { AttackGroup } from './groupMinionAttacks.ts';
import type { MinionCommand } from './minionCommands.ts';

/** A command pays once, even when the party splits its attacks across several targets. */
export async function rollCommandGroup(
	owner: NimbleCharacter,
	command: MinionCommand,
	group: AttackGroup,
	spend: () => Promise<void>,
): Promise<boolean> {
	const scene = canvas.scene;
	const target = scene?.tokens.get(group.targetId);
	if (!scene || (group.targetId && !target?.actor)) return false;
	const usedUp = pendingCardLines();
	const entries: MinionGroupAttackRollEntry[] = [];
	const attackers: Actor.Implementation[] = [];
	const sacrifices: Actor.Implementation[] = [];
	let grants = 0;
	for (const assignment of group.members) {
		const index = command.members.findIndex((member) => member.tokenId === assignment.tokenId);
		const member = command.members[index];
		const token = scene.tokens.get(assignment.tokenId);
		const actor = token?.actor;
		const item = actor?.items.get(member.itemId);
		if (!token || !actor?.isOwner || !item) return false;
		const selectedAction = item as unknown as ItemLike;
		const { damageRoll, held } = await rollMinionDamage(
			{
				targetActor: target?.actor as never,
				soleTargetActor: target?.actor ?? null,
				usedUp,
				sacrifice: assignment.sacrifice,
			},
			{ actor: actor as unknown as ActorWithActivateItem, selectedAction },
			command.formula,
		);
		const face = damageRoll.options.primaryDieBaseResult ?? damageRoll.primaryDieValue;
		if (assignment.sacrifice) sacrifices.push(actor);
		else if (
			!damageRoll.noDice &&
			!damageRoll.isMiss &&
			face !== undefined &&
			face === damageRoll.primaryDie?.faces
		)
			grants++;
		attackers.push(actor);
		entries.push(
			buildMinionAttackRollEntry({
				member: token.combatant ?? null,
				memberId: token.combatant?.id ?? member.tokenId,
				memberToken: token,
				memberName: localize('NIMBLE.actorSheet.hero.companions.numbered', {
					name: command.name,
					number: String(index + 1),
				}),
				selectedAction,
				selectedActionId: member.itemId,
				formula: assignment.sacrifice ? command.sacrificeLabel! : command.formula,
				damageRoll,
				held: held.primaryDie,
				mustAttackLabel: held.mustAttackOther?.label,
			}),
		);
	}
	const data = buildNcsGroupAttackChatData({
		speakerCombatant: undefined,
		speakerToken: scene.tokens.get(group.members[0].tokenId),
		speakerAlias: command.name,
		groupLabel: group.formula,
		targetTokenIds: group.targetId ? [group.targetId] : [],
		targetName: target?.name ?? localize('NIMBLE.actorSheet.hero.companions.noTarget'),
		rollEntries: entries,
		totalDamage: entries.reduce((sum, row) => sum + row.totalDamage, 0),
		skippedMembers: [],
		unsupportedWarnings: [],
	});
	ChatMessage.applyMode(data);
	const card = await ChatMessage.create(data as unknown as ChatMessage.CreateData);
	if (!card) return false;
	await spend();
	await usedUp.postOn(card as never);
	await Promise.all(attackers.map((actor) => fireAttackEvents(actor, card)));
	if (grants && command.summonOnMaxUuid) {
		await grantTokenSummons(
			owner,
			command.summonOnMaxUuid,
			grants,
			target
				? {
						sceneId: scene.id!,
						x: target.x,
						y: target.y,
						range: 1,
						adjacentTo: { name: target.name ?? '', width: target.width, height: target.height },
					}
				: undefined,
			command.name,
		);
	}
	for (const actor of sacrifices)
		await actor.update({ 'system.attributes.hp.value': 0 } as Actor.UpdateData);
	return true;
}
