import type { Moment } from './momentReached.js';

/** Until the end of the holder's next turn. */
export const HOLDER_NEXT_TURN_END: Moment = {
	kind: 'turn',
	boundary: 'end',
	clock: 'holder',
	span: 'nextTurn',
	value: null,
	units: null,
	who: null,
	event: null,
	effectName: '',
};
