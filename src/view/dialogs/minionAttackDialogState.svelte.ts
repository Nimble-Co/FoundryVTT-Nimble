import { onMount } from 'svelte';
import type { MinionAttackDialogProps } from '#types/components/MinionAttackDialog.d.ts';
import { registerCombatStateHooks } from '#utils/combat/combatState.ts';
import localize from '#utils/localize.ts';
import { tokenHoverIn, tokenHoverOut } from '#utils/tokens/tokenHoverHighlight.ts';
import { getCurrentUserTargetTokenIds } from '#utils/tokens/tokenTargetLookup.ts';
import { groupMinionAttacks } from '#view/actorSheets/hero/groupMinionAttacks.ts';

const label = (key: string, data?: Record<string, string>) =>
	localize(`NIMBLE.actorSheet.hero.companions.${key}`, data);

export function createMinionAttackDialogState(getProps: () => MinionAttackDialogProps) {
	const { command, restriction, dialog } = getProps();
	const ids = command.members.map((member) => member.tokenId);
	const controlled = ids.filter((id) => canvas.tokens?.get(id)?.controlled);
	const rows = $state(
		ids.map((tokenId, index) => ({
			tokenId,
			name: label('numbered', { name: command.name, number: String(index + 1) }),
			img: canvas.tokens?.get(tokenId)?.document.texture.src || command.img,
			included: !controlled.length || controlled.includes(tokenId),
			targetId: '',
			sacrifice: false,
		})),
	);
	type Row = (typeof rows)[number];
	let reason = $state(restriction());
	let highlighted = $state('');
	let reviewing = $state(false);
	let note = $state('');
	let choices = $state<string[]>([]);
	let recipient: Row | undefined;
	const active = $derived(rows.filter((row) => row.included));
	const assignments = $derived(
		active.map(({ tokenId, targetId, sacrifice }) => ({ tokenId, targetId, sacrifice })),
	);
	const groups = $derived(groupMinionAttacks(assignments, command.formula));
	const sacrifices = $derived(active.filter((row) => row.sacrifice));
	const blocked = $derived(reason || (active.length ? '' : label('pickAttackers')));
	const costKey = command.cost === 0 ? 'free' : command.cost === 1 ? 'action' : 'actions';
	const cost =
		command.cost === null
			? ''
			: localize(`NIMBLE.actorSheet.parts.rowCost.${costKey}`, { count: String(command.cost) });

	function locate(id: string) {
		if (highlighted === id) return;
		if (highlighted) tokenHoverOut(canvas.tokens?.get(highlighted));
		highlighted = id;
		if (id) tokenHoverIn(canvas.tokens?.get(id));
	}
	function leave(id: string) {
		if (highlighted === id) locate('');
	}
	onMount(() => {
		const stop = registerCombatStateHooks(() => {
			reason = restriction();
		});
		const hook = Hooks.on('hoverToken', (token, hover) => {
			const id = token.id;
			if (!id || !ids.includes(id) || reviewing) return;
			if (!hover) {
				leave(id);
				return;
			}
			locate(id);
			document.getElementById(rowId(id))?.scrollIntoView({ block: 'nearest' });
		});
		return () => {
			stop();
			Hooks.off('hoverToken', hook);
			locate('');
		};
	});
	function rowId(id: string) {
		return `minion-attack-${id}`;
	}
	function resetPicker() {
		choices = [];
		note = '';
		recipient = undefined;
	}
	function include(checked: boolean, only?: Row) {
		resetPicker();
		for (const row of rows) {
			if (only && row !== only) continue;
			row.included = checked;
			if (!checked) row.sacrifice = false;
		}
	}
	function assign(id: string) {
		for (const row of active) if (!recipient || recipient === row) row.targetId = id;
		resetPicker();
	}
	function useToken(selected: boolean, only?: Row) {
		resetPicker();
		recipient = only;
		const candidates = selected
			? (canvas.tokens?.controlled ?? []).map((token) => token.id)
			: getCurrentUserTargetTokenIds();
		choices = candidates.filter((id): id is string => {
			if (!id || ids.includes(id)) return false;
			const token = canvas.tokens?.get(id);
			return !!token?.actor && token.isVisible;
		});
		if (!choices.length) note = label(selected ? 'emptySelection' : 'emptyTarget');
		if (choices.length === 1) assign(choices[0]);
	}
	function clear() {
		for (const row of rows) row.targetId = '';
		resetPicker();
	}
	function attack() {
		reason = restriction();
		if (blocked) return;
		locate('');
		resetPicker();
		if (sacrifices.length && !reviewing) {
			reviewing = true;
			return;
		}
		void dialog.submit({ assignments });
	}
	return {
		rows,
		label,
		cost,
		include,
		assign,
		useToken,
		clear,
		resetPicker,
		locate,
		leave,
		rowId,
		attack,
		back() {
			reviewing = false;
		},
		get choices() {
			return choices;
		},
		get note() {
			return note;
		},
		get reviewing() {
			return reviewing;
		},
		get blocked() {
			return blocked;
		},
		get count() {
			return active.length;
		},
		get sacrifices() {
			return sacrifices;
		},
		get groups() {
			return groups;
		},
		get highlighted() {
			return highlighted;
		},
		get manualPlacement() {
			return command.summonOnMaxUuid && active.some((row) => !row.targetId && !row.sacrifice);
		},
	};
}
