import { keyedQueue } from '../keyedQueue.js';

/** The starts, ends and repairs of one actor run one at a time. */
export const transformations = keyedQueue();
