/**
 * The suite runs without isolation: the test files of a worker share one module cache and one
 * global object. The first file takes a snapshot of the globals that setup builds; each later file
 * puts them back, so a change that one file makes does not reach the next. The objects keep their
 * identity, because cached modules hold references to them.
 */

type Descriptors = Record<PropertyKey, PropertyDescriptor>;

interface Snapshot {
	objects: Map<object, Descriptors>;
	globalKeys: Map<PropertyKey, PropertyDescriptor>;
}

function isRecordableObject(value: unknown): value is object {
	if (value === null || typeof value !== 'object') return false;
	if (Array.isArray(value)) return true;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

function record(value: unknown, objects: Map<object, Descriptors>): void {
	if (!isRecordableObject(value) || objects.has(value)) return;
	const descriptors = Object.getOwnPropertyDescriptors(value) as Descriptors;
	objects.set(value, descriptors);
	for (const key of Reflect.ownKeys(descriptors)) {
		const descriptor = descriptors[key as keyof Descriptors];
		if ('value' in descriptor) record(descriptor.value, objects);
	}
}

function restoreObject(target: object, descriptors: Descriptors): void {
	if (Object.isFrozen(target)) return;
	for (const key of Reflect.ownKeys(target)) {
		if (!(key in descriptors) && !(Array.isArray(target) && key === 'length')) {
			Reflect.deleteProperty(target, key);
		}
	}
	for (const key of Reflect.ownKeys(descriptors)) {
		const descriptor = descriptors[key as keyof Descriptors];
		const current = Object.getOwnPropertyDescriptor(target, key);
		if (current && !current.configurable && !current.writable) continue;
		if (current && !current.configurable) {
			if ('value' in descriptor) Reflect.set(target, key, descriptor.value);
			continue;
		}
		Object.defineProperty(target, key, descriptor);
	}
}

let snapshot: Snapshot | null = null;

/** The snapshot of this worker, or null before the first test file took it. */
export function getGlobalSnapshot(): Snapshot | null {
	return snapshot;
}

/** Takes the snapshot of the global keys and of every plain object reachable from `roots`. */
export function takeGlobalSnapshot(roots: unknown[]): void {
	const objects = new Map<object, Descriptors>();
	for (const root of roots) record(root, objects);
	const globalKeys = new Map<PropertyKey, PropertyDescriptor>();
	for (const key of Reflect.ownKeys(globalThis)) {
		const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
		if (descriptor) globalKeys.set(key, descriptor);
	}
	snapshot = { objects, globalKeys };
}

/** Puts the globals and the recorded objects back as they were in the snapshot. */
export function restoreGlobalSnapshot({ objects, globalKeys }: Snapshot): void {
	for (const key of Reflect.ownKeys(globalThis)) {
		if (globalKeys.has(key)) continue;
		const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
		if (descriptor?.configurable) Reflect.deleteProperty(globalThis, key);
	}
	for (const [key, descriptor] of globalKeys) {
		const current = Object.getOwnPropertyDescriptor(globalThis, key);
		if (!('value' in descriptor) || !current || !('value' in current)) continue;
		if (current.value === descriptor.value) continue;
		if (current.configurable) Object.defineProperty(globalThis, key, descriptor);
		else if (current.writable) Reflect.set(globalThis, key, descriptor.value);
	}
	for (const [target, descriptors] of objects) restoreObject(target, descriptors);
}
