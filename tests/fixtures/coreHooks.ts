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
