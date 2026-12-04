import { describe, expect, it } from 'vitest';
import { STREAK_DURATION, type StreakFrame, streakFrame } from '../streakFrame.js';

const STEP = 1000 / 60;

/** Every frame of one streak at 60 frames per second. */
function play(options: { photosensitive: boolean; fadeToken: boolean }) {
	const frames: (StreakFrame & { now: number })[] = [];
	let previous = -1;
	for (let now = 0; previous < STREAK_DURATION; now += STEP) {
		frames.push({ now, ...streakFrame(previous, now, options) });
		previous = now;
	}
	return frames;
}

describe('streakFrame', () => {
	it('bursts once at the start and once at the end, with a ring where the token lands', () => {
		const frames = play({ photosensitive: false, fadeToken: true });
		const bursts = frames.flatMap(({ now, bursts }) => bursts.map((burst) => ({ burst, now })));
		expect(bursts.map(({ burst }) => burst)).toEqual(['start', 'end']);
		expect(bursts[0].now).toBe(0);
		expect(frames.some((frame) => frame.ring)).toBe(true);
	});

	it('has no burst and no ring in photosensitive mode, but still draws the streak', () => {
		const frames = play({ photosensitive: true, fadeToken: true });
		expect(frames.flatMap((frame) => frame.bursts)).toEqual([]);
		expect(frames.every((frame) => frame.ring === null)).toBe(true);
		expect(frames.some((frame) => frame.trail > 0 && frame.trail < 1)).toBe(true);
	});

	it('draws the streak from the start to the end, and never back', () => {
		const trail = play({ photosensitive: false, fadeToken: true }).map((frame) => frame.trail);
		expect(trail[0]).toBe(0);
		expect(trail.at(-1)).toBe(1);
		expect(trail.every((value, i) => i === 0 || value >= trail[i - 1])).toBe(true);
	});

	it('hides the token until the streak lands, then shows it in full', () => {
		const frames = play({ photosensitive: false, fadeToken: true });
		expect(frames[0].tokenAlpha).toBe(0);
		const landed = frames.find((frame) => frame.trail === 1);
		expect(landed?.tokenAlpha).toBeLessThan(1);
		expect(frames.at(-1)?.tokenAlpha).toBe(1);
	});

	it('leaves the token as it is when the move also walks', () => {
		const frames = play({ photosensitive: false, fadeToken: false });
		expect(frames.every((frame) => frame.tokenAlpha === 1)).toBe(true);
	});

	it('shows a fading copy of the token where it started, only at the start', () => {
		const frames = play({ photosensitive: false, fadeToken: true });
		expect(frames[0].ghost).toEqual({ alpha: 1, scale: 1 });
		const last = frames.findLastIndex((frame) => frame.ghost);
		expect(frames[last].now).toBeLessThan(200);
	});

	it('is done only after the last spark of the end burst has faded', () => {
		const frames = play({ photosensitive: false, fadeToken: true });
		expect(frames.filter((frame) => frame.done).map((frame) => frame.now)).toEqual([
			frames.at(-1)?.now,
		]);
		expect(frames.at(-1)?.now).toBeGreaterThanOrEqual(STREAK_DURATION);
	});
});
