import { describe, expect, it } from 'vitest';
import { prepareReplaced, type ReplaceableItem } from '../prepareReplaced.js';

const feature = (name: string, rules: unknown[] = [], extra: Partial<ReplaceableItem> = {}) =>
	({ type: 'feature', name, system: { identifier: '', rules }, ...extra }) as ReplaceableItem;

const replaces = (target: string, disabled = false) => ({
	type: 'replaceFeature',
	feature: target,
	disabled,
});

describe('prepareReplaced', () => {
	it('marks the feature that a Replace Feature rule names, with the name of the feature that replaces it', () => {
		const base = feature('Shield Bash!');
		const empowered = feature('Storm Bash', [replaces('shield-bash')]);

		prepareReplaced([base, empowered]);

		expect(base.replacedBy).toBe('Storm Bash');
		expect(empowered.replacedBy).toBeNull();
	});

	it('reads the stored identifier of the replaced feature', () => {
		const base = feature('Renamed Bash', [], { system: { identifier: 'shield-bash', rules: [] } });

		prepareReplaced([base, feature('Storm Bash', [replaces('shield-bash')])]);

		expect(base.replacedBy).toBe('Storm Bash');
	});

	it('does not replace with a disabled rule', () => {
		const base = feature('Shield Bash!');

		prepareReplaced([base, feature('Storm Bash', [replaces('shield-bash', true)])]);

		expect(base.replacedBy).toBeNull();
	});

	it('does not replace with a feature that the hero cannot use now', () => {
		const base = feature('Shield Bash!');
		const empowered = feature('Storm Bash', [replaces('shield-bash')], {
			unusable: 'NIMBLE.transformation.unusable.reason',
		});

		prepareReplaced([base, empowered]);

		expect(base.replacedBy).toBeNull();
	});

	it('makes the feature normal again when the feature that replaced it is gone', () => {
		const base = feature('Shield Bash!');
		prepareReplaced([base, feature('Storm Bash', [replaces('shield-bash')])]);

		prepareReplaced([base]);

		expect(base.replacedBy).toBeNull();
	});

	it('replaces only features, and never the feature that holds the rule', () => {
		const object = {
			type: 'object',
			name: 'Shield Bash',
			system: { identifier: '' },
		} as ReplaceableItem;
		const self = feature('Shield Bash', [replaces('shield-bash')]);

		prepareReplaced([object, self]);

		expect(object.replacedBy).toBeNull();
		expect(self.replacedBy).toBeNull();
	});

	it('reads a feature that has no name', () => {
		const unnamed = { type: 'feature', system: { identifier: '' } } as unknown as ReplaceableItem;

		prepareReplaced([unnamed, feature('Storm Bash', [replaces('shield-bash')])]);

		expect(unnamed.replacedBy).toBeNull();
	});
});
