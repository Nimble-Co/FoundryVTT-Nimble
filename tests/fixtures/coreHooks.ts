import { vi } from 'vitest';

type Handler = (...args: never[]) => unknown;

/** Foundry's `Hooks`. As in core, `on` reads `this`, so it throws when it is called without `Hooks`. */
export class CoreHooks {
	#id = 1;
	readonly handlers = new Map<string, Handler>();

	on(name: string, handler: Handler): number {
		this.handlers.set(name, handler);
		return this.#id++;
	}

	once(name: string, handler: Handler): number {
		return this.on(name, handler);
	}

	call(name: string, ...args: unknown[]): unknown {
		return this.handlers.get(name)?.(...(args as never[]));
	}
}

type ReplayedHandler = (...args: unknown[]) => unknown;

/**
 * A fresh `Hooks` stub that keeps every handler of each event and runs them all on `callAll`.
 * The test file installs `hooks` itself.
 */
export function replayingHooks() {
	const handlers = new Map<string, ReplayedHandler[]>();
	const hooks = {
		on: vi.fn((event: string, handler: ReplayedHandler) => {
			handlers.set(event, [...(handlers.get(event) ?? []), handler]);
			return 1;
		}),
		once: vi.fn(),
		off: vi.fn(),
		call: vi.fn(),
		callAll: vi.fn((event: string, ...args: unknown[]) => {
			for (const handler of handlers.get(event) ?? []) handler(...args);
			return true;
		}),
	};
	return { hooks, handlers };
}
