import { afterEach, describe, expect, it, vi } from 'vitest';
import { inlineUseFixture } from '../../../../tests/fixtures/inlineUse.js';
import { requestApplyUserDamage } from '../applyUserDamageRequest.js';

const user = game.user as unknown as { id: string; isGM: boolean };
const saved = { id: user.id, isGM: user.isGM };

afterEach(() => {
	Object.assign(user, saved);
});

describe('requestApplyUserDamage', () => {
	it('deals the damage of an outcome on an Inline Use', async () => {
		Object.assign(user, { id: 'gm', isGM: true });
		const fixture = inlineUseFixture<{ applyUserDamageRequested: ReturnType<typeof vi.fn> }>({
			type: 'spell',
		});
		try {
			fixture.use.applyUserDamageRequested = vi.fn(async () => true);

			expect(await requestApplyUserDamage({ messageId: 'inlineUse', nodeId: 'hurt' })).toBe(true);
			expect(fixture.use.applyUserDamageRequested).toHaveBeenCalledWith('hurt', {
				userId: 'gm',
				viaSocket: false,
			});
		} finally {
			fixture.restore();
		}
	});
});
