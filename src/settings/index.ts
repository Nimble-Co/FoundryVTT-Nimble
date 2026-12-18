import type { Component } from 'svelte';
import GenericDialog from '#documents/dialogs/GenericDialog.svelte.js';
import { SYSTEM_ID } from '#system';
import DiceTestbench from '#view/debug/DiceTestbench.svelte';
import LanguageCustomizationDialog from '#view/dialogs/LanguageCustomizationDialog.svelte';
import { watchPartyInventoryHolder } from '../documents/actor/partyInventoryHolder.js';
import { MigrationRunnerBase } from '../migration/MigrationRunnerBase.js';
import { registerActorSheetSettings } from './actorSheetSettings.js';
import { registerActorTransformPresetSetting } from './actorTransformPresetSettings.js';
import { registerAdjacencySettings } from './adjacencySettings.js';
import { registerChaosTableSettings } from './chaosTableSettings.js';
import { registerCombatTrackerSettings } from './combatTrackerSettings.js';
import { AUTO_ADD_CHARACTER_TO_COMBAT_ON_INITIATIVE_ROLL_SETTING_KEY } from './initiativeSettings.js';
import { registerLanguageSettings } from './languageSettings.js';
import { registerMulticlassSettings } from './multiclassSettings.js';
import { registerNcswSettings } from './ncswSettings.js';
import { registerAutomationSettings } from './registerAutomationSettings.js';
import { registerDiceSoNiceSettings } from './registerDiceSoNiceSettings.js';
import { registerSpellSchoolSettings } from './registerSpellSchoolSettings.js';
import { registerSupportReportMenu } from './registerSupportReportMenu.js';
import { registerWorldMigrationMenu } from './registerWorldMigrationMenu.js';
import { registerSpellScrollSettings } from './spellScrollSettings.js';

export const DEBUG_MODE_SETTING_KEY = 'debugMode';

function rerenderSettingsConfigIfOpen(): void {
	const apps = Object.values(ui.windows ?? {}) as Array<{
		rerender?: () => void;
		render?: (force?: boolean) => void;
		constructor: { name: string };
	}>;
	for (const app of apps) {
		if (app.constructor?.name === 'SettingsConfig') {
			app.render?.(false);
		}
	}
	const v2 = (foundry.applications?.instances ?? new Map()) as Map<
		string,
		{ constructor: { name: string }; render?: (force?: boolean) => void }
	>;
	v2.forEach((app) => {
		if (app.constructor?.name === 'SettingsConfig') {
			app.render?.(false);
		}
	});
}

export function isDebugModeEnabled(): boolean {
	const settings = game.settings?.settings as { has: (key: string) => boolean } | undefined;
	if (!settings?.has(`${SYSTEM_ID}.${DEBUG_MODE_SETTING_KEY}`)) return false;
	return Boolean(game.settings.get(SYSTEM_ID as 'core', DEBUG_MODE_SETTING_KEY as 'rollMode'));
}

export const settings = [];

export default function registerSystemSettings() {
	game.settings.register(
		SYSTEM_ID as 'core',
		'autoExpandRolls' as 'rollMode',
		{
			name: 'NIMBLE.settings.autoExpandRolls.name',
			hint: 'NIMBLE.settings.autoExpandRolls.hint',
			scope: 'client',
			config: true,
			type: Boolean,
			default: false,
		} as unknown as Parameters<typeof game.settings.register>[2],
	);

	game.settings.register(
		SYSTEM_ID as 'core',
		'hideRolls' as 'rollMode',
		{
			name: 'NIMBLE.hints.hideRollsFromPlayersByDefault',
			hint: 'NIMBLE.hints.hideRollsFromPlayersByDefaultHint',
			scope: 'client',
			config: true,
			type: Boolean,
			default: false,
		} as unknown as Parameters<typeof game.settings.register>[2],
	);

	game.settings.register(
		SYSTEM_ID as 'core',
		AUTO_ADD_CHARACTER_TO_COMBAT_ON_INITIATIVE_ROLL_SETTING_KEY as 'rollMode',
		{
			name: 'NIMBLE.settings.autoAddCharacterToCombatOnInitiativeRoll.name',
			hint: 'NIMBLE.settings.autoAddCharacterToCombatOnInitiativeRoll.hint',
			scope: 'world',
			config: true,
			type: Boolean,
			default: false,
		} as unknown as Parameters<typeof game.settings.register>[2],
	);

	registerActorSheetSettings();
	registerMulticlassSettings();
	registerAdjacencySettings();

	registerAutomationSettings();
	registerWorldMigrationMenu();
	registerSupportReportMenu();

	registerCombatTrackerSettings();
	registerDiceSoNiceSettings();
	registerChaosTableSettings();
	registerActorTransformPresetSetting();
	watchPartyInventoryHolder();
	registerNcswSettings();
	registerLanguageSettings();
	registerSpellSchoolSettings();
	registerSpellScrollSettings();
	// Custom conditions register from the `i18nInit` hook in `nimble.ts`: their merge into CONFIG
	// has to beat document initialization, which happens before `setup` runs.

	game.settings.register(
		SYSTEM_ID as 'core',
		DEBUG_MODE_SETTING_KEY as 'rollMode',
		{
			name: 'NIMBLE.settings.debugMode.name',
			hint: 'NIMBLE.settings.debugMode.hint',
			scope: 'client',
			config: true,
			type: Boolean,
			default: false,
			onChange: () => {
				rerenderSettingsConfigIfOpen();
			},
		} as unknown as Parameters<typeof game.settings.register>[2],
	);

	game.settings.register(
		SYSTEM_ID as 'core',
		'worldSchemaVersion' as 'rollMode',
		{
			name: 'World Schema Version',
			hint: 'Tracks the current migration version of this world',
			scope: 'world',
			config: false,
			type: Number,
			default: MigrationRunnerBase.MINIMUM_SAFE_VERSION,
		} as unknown as Parameters<typeof game.settings.register>[2],
	);

	const createAttributionElement = () => {
		const wrapper = document.createElement('div');
		wrapper.className = 'nimble-attribution-wrapper';
		wrapper.innerHTML = `
			<hr class="nimble-attribution__divider">
			<section class="nimble-attribution">
				<div class="nimble-attribution__icon">
					<i class="fa-solid fa-heart"></i>
				</div>
				<div class="nimble-attribution__content">
					<p class="nimble-attribution__text">
						The Nimble system for Foundry VTT is free for anyone who already owns the content,
						is trying the system out, or cannot afford to purchase it right now. If you enjoy
						Nimble and are able, please consider supporting the game by purchasing the official content.
					</p>
					<a href="https://nimblerpg.com" target="_blank" rel="noopener noreferrer" class="nimble-attribution__link">
						<i class="fa-solid fa-external-link"></i>
						nimblerpg.com
					</a>
				</div>
			</section>
		`;
		return wrapper;
	};

	Hooks.on('renderSettingsConfig', (_app: unknown, html: HTMLElement | JQuery) => {
		const element = html instanceof HTMLElement ? html : html[0];
		if (!element) return;

		const systemTab =
			element.querySelector('section[data-tab="system"]') ||
			element.querySelector('section[data-category="system"]');
		if (!systemTab) return;

		if (systemTab.querySelector('.nimble-attribution')) return;

		systemTab.appendChild(createAttributionElement());
	});

	Hooks.on('renderSettingsConfig', (_app: unknown, html: HTMLElement | JQuery) => {
		if (!game.user?.isGM) return;

		const element = html instanceof HTMLElement ? html : html[0];
		if (!element) return;

		const systemTab =
			element.querySelector('section[data-tab="system"]') ||
			element.querySelector('section[data-category="system"]');
		if (!systemTab) return;

		if (systemTab.querySelector('.nimble-language-customization-launch')) return;

		const wrapper = document.createElement('div');
		wrapper.className = 'form-group nimble-language-customization-launch';

		const label = document.createElement('label');
		label.textContent = game.i18n.localize('NIMBLE.settings.languageCustomization.name');

		const fields = document.createElement('div');
		fields.className = 'form-fields';

		const button = document.createElement('button');
		button.type = 'button';
		button.innerHTML = `<i class="fa-solid fa-language"></i> ${game.i18n.localize(
			'NIMBLE.settings.languageCustomization.button',
		)}`;
		button.addEventListener('click', (ev) => {
			ev.preventDefault();
			const dialog = GenericDialog.getOrCreate(
				game.i18n.localize('NIMBLE.settings.languageCustomization.title'),
				LanguageCustomizationDialog as unknown as Component<Record<string, never>>,
				{},
				{
					uniqueId: 'nimble-language-customization',
					icon: 'fa-solid fa-language',
					width: 640,
					resizable: true,
				},
			);
			dialog.render(true);
		});

		fields.appendChild(button);

		const hint = document.createElement('p');
		hint.className = 'hint';
		hint.textContent = game.i18n.localize('NIMBLE.settings.languageCustomization.hint');

		wrapper.appendChild(label);
		wrapper.appendChild(fields);
		wrapper.appendChild(hint);

		// Surface the launcher at the top of the system tab so it's easy to find.
		systemTab.prepend(wrapper);
	});

	Hooks.on('renderSettingsConfig', (_app: unknown, html: HTMLElement | JQuery) => {
		const element = html instanceof HTMLElement ? html : html[0];
		if (!element) return;
		if (!isDebugModeEnabled()) return;
		if (element.querySelector('.nimble-dice-testbench-launch')) return;

		const checkbox =
			element.querySelector<HTMLInputElement>(`input[name="${SYSTEM_ID}.debugMode"]`) ??
			element.querySelector<HTMLInputElement>(`[name="${SYSTEM_ID}.debugMode"]`);
		if (!checkbox) return;

		const formGroup = checkbox.closest('.form-group') ?? checkbox.closest('div');
		if (!formGroup || !formGroup.parentElement) return;

		const wrapper = document.createElement('div');
		wrapper.className = 'form-group nimble-dice-testbench-launch';
		const label = document.createElement('label');
		label.textContent = '';
		const fields = document.createElement('div');
		fields.className = 'form-fields';
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = game.i18n.localize('NIMBLE.settings.debugMode.openTestbench');
		button.addEventListener('click', (ev) => {
			ev.preventDefault();
			const dialog = GenericDialog.getOrCreate(
				game.i18n.localize('NIMBLE.diceTestbench.title'),
				DiceTestbench as unknown as Component<Record<string, never>>,
				{},
				{
					uniqueId: 'nimble-dice-testbench',
					icon: 'fa-solid fa-dice-d20',
					width: 900,
					resizable: true,
				},
			);
			dialog.render(true);
		});
		fields.appendChild(button);
		wrapper.appendChild(label);
		wrapper.appendChild(fields);

		formGroup.parentElement.insertBefore(wrapper, formGroup.nextSibling);
	});
}
