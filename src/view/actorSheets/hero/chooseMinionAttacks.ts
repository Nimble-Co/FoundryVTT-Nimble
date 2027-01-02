import { registerCombatStateHooks } from '#utils/combat/combatState.js';
import localize from '#utils/localize.ts';
import { tokenHoverIn, tokenHoverOut } from '#utils/tokens/tokenHoverHighlight.js';
import { getCurrentUserTargetTokenIds } from '#utils/tokens/tokenTargetLookup.js';
import { groupMinionAttacks, type MinionAssignment } from './groupMinionAttacks.ts';
import type { MinionCommand } from './minionCommands.ts';

const words = 'NIMBLE.actorSheet.hero.companions';
const label = (key: string, data?: Record<string, string>) => localize(`${words}.${key}`, data);

export interface CommandWindow {
	dialog?: { bringToFront(): void };
}

export async function chooseMinionAttacks(
	command: MinionCommand,
	restriction: () => string,
	session: CommandWindow,
): Promise<MinionAssignment[]> {
	const escapeHtml = foundry.utils.escapeHTML;
	const ids = command.members.map((member) => member.tokenId);
	const controlled = ids.filter((id) => canvas.tokens?.get(id)?.controlled);
	const tokens = (canvas.tokens?.placeables ?? []).filter(
		(token) => token.actor && token.isVisible && token.id && !ids.includes(token.id),
	);
	const names = new Map<string, string>([['', label('noTarget')]]);
	for (const token of tokens) {
		const same = tokens.filter((other) => other.name === token.name);
		const name = token.name ?? '';
		names.set(
			token.id!,
			same.length > 1 ? label('numbered', { name, number: String(same.indexOf(token) + 1) }) : name,
		);
	}
	const targets = getCurrentUserTargetTokenIds().filter((id) => names.has(id));
	const options = Array.from(
		names,
		([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`,
	).join('');
	const rows = ids
		.map((id, index) => {
			const name = label('numbered', { name: command.name, number: String(index + 1) });
			const selected = !controlled.length || controlled.includes(id);
			return `<div class="flexrow" data-attacker="${escapeHtml(id)}">
   <label><input type="checkbox" name="include" ${selected ? 'checked' : ''} aria-label="${escapeHtml(label('chooseAttacker', { name }))}">${escapeHtml(name)}</label>
   <select aria-label="${escapeHtml(label('chooseTarget', { name }))}">${options}</select>
   ${command.sacrificeLabel ? `<label><input type="checkbox" name="sacrifice">${escapeHtml(command.sacrificeLabel)}</label>` : ''}
  </div>`;
		})
		.join('');
	const content = `<p>${escapeHtml(label('moveFirst', { walk: String(command.walk), reach: String(command.reach) }))}</p>
 ${command.sacrificeLabel ? `<p>${escapeHtml(label('sacrifice', { name: command.sacrificeLabel }))}</p>` : ''}
 <div class="flexrow">
 <label><input type="checkbox" name="all">${escapeHtml(label('allAttack'))}</label>
 <select name="same" aria-label="${escapeHtml(label('sameTarget'))}"><option value="*" disabled selected>${escapeHtml(label('sameTarget'))}</option>${options}</select>
 </div>
 ${targets.length > 1 ? `<button type="button" data-split>${escapeHtml(label('splitTargets'))}</button>` : ''}
 <div style="max-height:45vh;overflow:auto">${rows}</div>
 <strong data-summary aria-live="polite"></strong>
 <div role="status" data-restriction></div>`;
	let assignments: MinionAssignment[] = [];
	let unsubscribe: (() => void) | undefined;
	function render(_event: Event, dialog: { element: HTMLElement; bringToFront(): void }) {
		session.dialog = dialog;
		const root = dialog.element;
		const all = root.querySelector<HTMLInputElement>('input[name=all]')!;
		const same = root.querySelector<HTMLSelectElement>('select[name=same]')!;
		const controls = Array.from(root.querySelectorAll<HTMLElement>('[data-attacker]'), (row) => {
			const tokenId = row.dataset.attacker!;
			const token = canvas.tokens?.get(tokenId);
			row.addEventListener('mouseenter', () => tokenHoverIn(token));
			row.addEventListener('mouseleave', () => tokenHoverOut(token));
			return {
				tokenId,
				include: row.querySelector<HTMLInputElement>('[name=include]')!,
				target: row.querySelector('select')!,
				sacrifice: row.querySelector<HTMLInputElement>('[name=sacrifice]'),
			};
		});
		function refresh(select = false) {
			assignments = [];
			for (const { include, tokenId, target, sacrifice } of controls) {
				target.disabled = !include.checked;
				if (sacrifice) sacrifice.disabled = !include.checked;
				if (include.checked)
					assignments.push({ tokenId, targetId: target.value, sacrifice: !!sacrifice?.checked });
			}
			all.checked = assignments.length === controls.length;
			all.indeterminate = !all.checked && assignments.length > 0;
			const attack = root.querySelector<HTMLButtonElement>('button[data-action=attack]');
			const missingTarget =
				!!command.summonOnMaxUuid &&
				assignments.some((entry) => !entry.targetId && !entry.sacrifice);
			const reason = restriction();
			root.querySelector<HTMLElement>('[data-restriction]')!.textContent = reason;
			if (attack) attack.disabled = !!reason || !assignments.length || missingTarget;
			root.querySelector<HTMLElement>('[data-summary]')!.textContent =
				groupMinionAttacks(assignments, command.formula)
					.map((group) => `${names.get(group.targetId)} · ${group.formula}`)
					.join('   /   ') + (missingTarget ? ` · ${label('requireTarget')}` : '');
			if (!select || reason) return;
			canvas.tokens?.releaseAll();
			for (const { tokenId } of assignments)
				canvas.tokens?.get(tokenId)?.control({ releaseOthers: false });
		}
		function split() {
			const active = controls.filter((entry) => entry.include.checked);
			active.forEach(({ target }, index) => {
				target.value = targets[Math.floor((index * targets.length) / active.length)] ?? '';
			});
			refresh(true);
		}
		root.querySelector('[data-split]')?.addEventListener('click', split);
		root.addEventListener('change', (event) => {
			if (event.target === all) for (const entry of controls) entry.include.checked = all.checked;
			if (event.target === same) {
				for (const entry of controls) entry.target.value = same.value;
				same.value = '*';
			}
			refresh(event.target === all || controls.some((entry) => entry.include === event.target));
		});
		unsubscribe?.();
		unsubscribe = registerCombatStateHooks(() => refresh());
		split();
	}
	try {
		const confirmed = await foundry.applications.api.DialogV2.wait({
			window: { title: label('commandAttack', { name: command.name }) },
			position: { width: command.sacrificeLabel ? 580 : 460 },
			content,
			render,
			buttons: [
				{ action: 'attack', label: label('rollAttacks'), callback: () => true },
				{ action: 'cancel', label: localize('NIMBLE.ui.cancel'), callback: () => false },
			],
			modal: false,
			rejectClose: false,
		} as never);
		return confirmed === true ? assignments : [];
	} finally {
		unsubscribe?.();
		tokenHoverOut(null);
	}
}
