/** Milliseconds from the move. */
const GHOST_END = 130;
const TRAIL_START = 70;
const TRAIL_END = 330;
export const END_BURST_AT = 320;
/** The longest life of a spark of the end burst: the streak lasts until the last one fades. */
export const END_BURST_LIFE = 660;
const RING_END = 680;
const TOKEN_IN_END = 520;
export const STREAK_DURATION = END_BURST_AT + END_BURST_LIFE + 20;

export type StreakBurst = 'start' | 'end';

export interface StreakFrame {
	/** A copy of the token where it started, shrinking as it fades. */
	ghost: { alpha: number; scale: number } | null;
	/** How far along the path the streak has come, from 0 to 1. */
	trail: number;
	/** The ring that grows and fades where the token lands. */
	ring: { grow: number; fade: number } | null;
	tokenAlpha: number;
	/** The bursts that start in this frame. */
	bursts: StreakBurst[];
	done: boolean;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const part = (now: number, from: number, to: number) => clamp((now - from) / (to - from));
const easeOut = (progress: number) => 1 - (1 - progress) ** 3;

/**
 * What a teleport streak shows `now` ms after the move, with `previous` the time of the frame
 * before (negative for the first frame). Photosensitive mode leaves out the bursts and the ring.
 */
export function streakFrame(
	previous: number,
	now: number,
	{ photosensitive, fadeToken }: { photosensitive: boolean; fadeToken: boolean },
): StreakFrame {
	const crossed = (at: number) => previous < at && now >= at;
	const bursts: StreakBurst[] = [];
	if (!photosensitive && crossed(0)) bursts.push('start');
	if (!photosensitive && crossed(END_BURST_AT)) bursts.push('end');

	const gone = easeOut(part(now, 0, GHOST_END));
	const ring = part(now, END_BURST_AT, RING_END);
	return {
		ghost: now < GHOST_END ? { alpha: 1 - gone, scale: 1 - 0.7 * gone } : null,
		trail: part(now, TRAIL_START, TRAIL_END),
		ring: !photosensitive && ring > 0 && ring < 1 ? { grow: easeOut(ring), fade: 1 - ring } : null,
		tokenAlpha: fadeToken ? easeOut(part(now, END_BURST_AT, TOKEN_IN_END)) : 1,
		bursts,
		done: now >= STREAK_DURATION,
	};
}
