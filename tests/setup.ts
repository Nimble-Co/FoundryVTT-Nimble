import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup } from '@testing-library/svelte';
import { afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';

import { getGlobalSnapshot, restoreGlobalSnapshot, takeGlobalSnapshot } from './globalSnapshot.ts';
import {
	configStructure,
	createGameMock,
	foundryApiMocks,
	globalFoundryMocks,
	MockRollConstructor,
	uiMock,
} from './mocks/foundry.js';

const snapshot = getGlobalSnapshot();
if (snapshot) {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	vi.resetAllMocks();
	vi.useRealTimers();
	restoreGlobalSnapshot(snapshot);
	(globalThis.Roll as unknown as { mockReset(): void }).mockReset();
} else {
	await setUpGlobals();
	const globals = globalThis as unknown as Record<string, unknown>;
	takeGlobalSnapshot([
		globals.CONFIG,
		globals.game,
		globals.ui,
		globals.foundry,
		globals.Hooks,
		globals.CONST,
		(await import('../src/managers/ItemActivationManager.js')).testDependencies,
		(await import('../src/utils/useItemStep/pickStepItem.js')).useItemStepDependencies,
	]);
}

// Cleanup after each test
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

async function setUpGlobals(): Promise<void> {
	// Mock Foundry's String.prototype.slugify extension.
	// Foundry VTT adds this to String.prototype at runtime; the test environment
	// does not load Foundry, so any source code that calls .slugify() will throw
	// without this polyfill.
	(String.prototype as unknown as { slugify(opts?: { strict?: boolean }): string }).slugify =
		function slugify(this: string, { strict = false }: { strict?: boolean } = {}): string {
			const clean = this.normalize('NFD')
				.replace(/\p{M}/gu, '')
				.toLowerCase()
				.replace(/'/g, '')
				.replace(/[^a-zA-Z0-9\s-]/g, ' ')
				.trim()
				.replace(/[\s-]+/g, '-');
			return strict ? clean.replace(/[^a-zA-Z0-9-]/g, '') : clean;
		};

	// Mock Foundry global object required setup before importing config
	// CRITICAL: These document classes must be mocked BEFORE any code tries to extend them
	// They are global Foundry classes, not part of the foundry object
	Object.assign(globalThis, globalFoundryMocks);

	// Mock the ui global for notifications
	(globalThis as object as { ui: typeof uiMock }).ui = uiMock;

	// Mock foundry object for utilities and APIs
	// foundryApiMocks already includes a trackable Roll mock
	(globalThis as object as { foundry: typeof foundryApiMocks }).foundry = foundryApiMocks;

	// Also set Roll on globalThis for compatibility
	(globalThis as object as { Roll: typeof foundryApiMocks.dice.Roll }).Roll =
		foundryApiMocks.dice.Roll;

	// Store the constructor on globalThis so tests can reset the mock if needed
	globalThis.__MockRollConstructor = MockRollConstructor;

	// Load language file for i18n localization
	const langData = JSON.parse(readFileSync(join(process.cwd(), 'public/lang/en.json'), 'utf-8'));

	// Mock Foundry game object with localization functionality
	(globalThis as object as { game: ReturnType<typeof createGameMock> }).game =
		createGameMock(langData);

	// Initialize CONFIG with required properties before calling init()
	(globalThis as object as { CONFIG: typeof configStructure }).CONFIG = configStructure;

	// Import and call init() to set up CONFIG.NIMBLE and other config
	const init = (await import('../src/hooks/init.js')).default;
	init();

	// Import and call i18nInit() to translate all CONFIG.NIMBLE strings
	const i18nInit = (await import('../src/hooks/i18nInit.js')).default;
	i18nInit();
}
