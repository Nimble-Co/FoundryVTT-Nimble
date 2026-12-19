import { onTestFinished } from 'vitest';

/** An unidentified ring: its real name is "Ring of Flight", a player sees "Plain Ring". */
export function unidentifiedRing() {
	return {
		name: 'Ring of Flight',
		type: 'object',
		system: {
			identified: false,
			unidentifiedName: 'Plain Ring',
			description: {
				public: '<p>You can fly.</p>',
				unidentified: '<p>A plain band.</p>',
				secret: '',
			},
		},
	};
}

/** Makes the current user a GM or a player until the test ends. */
export function setUserIsGm(isGM: boolean): void {
	const user = game.user as unknown as { isGM?: boolean };
	const before = user.isGM;
	user.isGM = isGM;
	onTestFinished(() => {
		user.isGM = before;
	});
}
