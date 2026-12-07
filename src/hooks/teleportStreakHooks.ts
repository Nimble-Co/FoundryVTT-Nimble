import { showTeleportStreaks } from '../canvas/teleportStreak/showTeleportStreaks.js';
import {
	loadTeleportStreakTextures,
	stopTeleportStreaks,
} from '../canvas/teleportStreak/teleportStreak.js';

let registered = false;

/** Teleport streaks: played on each move, ended with the scene or the token. */
export default function registerTeleportStreakHooks(): void {
	if (registered) return;
	registered = true;
	Hooks.on('canvasReady', () => {
		void loadTeleportStreakTextures().catch((error) =>
			console.warn('Nimble | Could not load the teleport textures.', error),
		);
	});
	Hooks.on('canvasTearDown', () => stopTeleportStreaks());
	Hooks.on('moveToken', showTeleportStreaks as never);
	Hooks.on('deleteToken', (document: { id: string | null }) => {
		if (document.id) stopTeleportStreaks(document.id);
	});
}
