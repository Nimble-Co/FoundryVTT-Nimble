import { NIMBLE } from './config.js';

// Dialogs
import NimbleNexusImportDialog from './import/nimbleNexus/NimbleNexusImportDialog.svelte.js';
// Macros
import { activateHeroicActionMacro } from './macros/activateHeroicActionMacro.ts';
import { activateItemMacro } from './macros/activateItemMacro.ts';
import { createHeroicActionMacro } from './macros/createHeroicActionMacro.ts';
import { createMacro } from './macros/createMacro.ts';
// Managers
import { ConditionManager } from './managers/ConditionManager.js';
import { ModifierManager } from './managers/ModifierManager.js';

const managers = {
	ConditionManager,
	ModifierManager,
};

const NIMBLE_GAME = {
	/** Filled by `registerSheets` in the init hook. */
	applications: {} as Record<string, unknown>,
	conditions: new ConditionManager(),
	config: NIMBLE,
	dice: {},
	documentClasses: {
		...NIMBLE.Actor.documentClasses,
		...NIMBLE.Combat.documentClass,
		...NIMBLE.Combatant.documentClass,
		...NIMBLE.Item.documentClasses,
	},
	dialogs: {
		NimbleNexusImportDialog,
	},
	macros: {
		activateHeroicActionMacro,
		activateItemMacro,
		createHeroicActionMacro,
		createMacro,
	},
	managers,
	migrations: {},
	utils: {},
};

export { NIMBLE_GAME };
