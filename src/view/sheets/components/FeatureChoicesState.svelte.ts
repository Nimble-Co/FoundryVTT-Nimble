import type { NimbleFeatureItem } from '#documents/item/feature.js';
import localize from '#utils/localize.js';
import { parseLevels } from '../FeatureSheetUtils.ts';

type Option = NimbleFeatureItem['system']['levelUpOptions'][number];
type Rule = Record<string, unknown>;
type Kind = 'friends' | 'companion';
const TEXT = 'NIMBLE.featureSheet.choices';

function list(text: string) {
	return [
		...new Set(
			text
				.split(',')
				.map((part) => part.trim())
				.filter(Boolean),
		),
	];
}

function draft(option: Option) {
	return {
		option,
		open: !option.label,
		levels: option.applyAtLevels.join(', '),
		groups: option.selectionGroups.join(', '),
		creatures: option.companion?.creatures.join(', ') ?? '',
	};
}

type Draft = ReturnType<typeof draft>;

function grants(option: Option) {
	return option.rules.filter((rule) => rule.type === 'grantItem' && !rule.disabled);
}

function validate(rows: Draft[]): string | null {
	const sets: Set<string>[] = [];
	for (const { option, levels, groups } of rows) {
		if (!option.label.trim()) return 'missingLabel';
		if (
			levels.trim() &&
			levels.split(',').some((part) => !/^\d+$/.test(part.trim()) || !parseLevels(part).length)
		)
			return 'invalidLevel';
		const config = option.companion;
		if (!config) {
			if (
				!list(groups).length ||
				!Number.isInteger(option.selectionCount) ||
				option.selectionCount < 1
			)
				return 'missingGroup';
			continue;
		}
		const included = grants(option).map((rule) => String(rule.uuid ?? ''));
		if (!included.length || included.some((uuid) => !uuid)) return 'missingGrant';
		const all = [...included, ...config.abilities];
		if (new Set(all).size !== all.length) return 'duplicate';
		if (
			config.abilities.length &&
			(!config.group.trim() || !Number.isInteger(config.count) || config.count < 1)
		)
			return 'missingTrade';
		// The sheet identifies the chosen option by its grants, including on existing actors.
		const current = new Set(included);
		if (
			sets.some(
				(other) =>
					included.every((uuid) => other.has(uuid)) ||
					[...other].every((uuid) => current.has(uuid)),
			)
		)
			return 'ambiguous';
		sets.push(current);
	}
	return null;
}

export function createFeatureChoices(getItem: () => NimbleFeatureItem) {
	const stored = $derived(getItem().reactive.system.levelUpOptions ?? []);
	const supported = $derived(
		stored.every(
			(option) =>
				!option.releases?.count &&
				(option.companion ? !option.selectionGroups.length : option.selectionGroups.length > 0),
		) && stored.every((option) => !!option.companion === !!stored[0]?.companion),
	);
	const rules = $derived((getItem().reactive.system.rules ?? []) as unknown as Rule[]);
	const summons = $derived(rules.filter((rule) => rule.type === 'summon'));
	let rows = $state<Draft[]>([]);
	let editing = $state(false);
	let saving = $state(false);
	let error = $state('');
	let original = '';
	const kind = $derived(rows[0]?.option.companion ? 'companion' : rows.length ? 'friends' : null);
	const addSummon = $derived(kind === 'companion' && !summons.length);

	function edit() {
		original = JSON.stringify(stored);
		rows = (JSON.parse(original) as Option[]).map(draft);
		editing = true;
		error = '';
	}

	function add(next: Kind) {
		if (!editing) edit();
		rows.push(
			draft({
				id: foundry.utils.randomID(),
				label: '',
				applyAtLevels: [],
				rules: [],
				selectionGroups: [],
				selectionCount: 1,
				releases: { group: '', count: 0 },
				companion:
					next === 'companion'
						? { group: '', count: 1, abilities: [], creatureLabel: '', creatures: [], image: '' }
						: null,
			}),
		);
	}

	function addGrant(option: Option, uuid: string) {
		if (!uuid) return;
		option.rules.push({
			type: 'grantItem',
			id: foundry.utils.randomID(),
			uuid,
			disabled: false,
			priority: option.rules.length + 1,
			predicate: {},
			label: '',
			identifier: '',
			inMemoryOnly: false,
			allowDuplicate: false,
			quantity: null,
		});
	}

	async function save() {
		if (saving) return;
		const problem = validate(rows);
		if (problem) {
			error = problem;
			return;
		}
		if (original !== JSON.stringify(stored)) {
			error = 'changed';
			return;
		}
		if (
			kind === 'companion' &&
			!addSummon &&
			!summons.some(
				(rule) =>
					!rule.disabled && rule.presence === 'abstracted' && rule.broughtIn === 'permanent',
			)
		) {
			error = 'needsSummon';
			return;
		}
		saving = true;
		try {
			const options = rows.map(({ option, levels, groups, creatures }) => ({
				...option,
				label: option.label.trim(),
				applyAtLevels: parseLevels(levels),
				selectionGroups: list(groups),
				companion: option.companion
					? {
							...option.companion,
							creatureLabel: option.companion.creatureLabel?.trim() ?? '',
							creatures: list(creatures),
							group: option.companion.group.trim(),
							image: option.companion.image.trim(),
							count: option.companion.abilities.length ? option.companion.count : 1,
						}
					: null,
			}));
			const changes: Record<string, unknown> = {
				'system.levelUpOptions': $state.snapshot(options),
			};
			if (addSummon) {
				const id = foundry.utils.randomID();
				changes['system.rules'] = [
					...foundry.utils.deepClone(rules),
					{
						type: 'summon',
						id,
						identifier: id,
						label: getItem().name,
						disabled: false,
						priority: rules.length + 1,
						predicate: {},
						presence: 'abstracted',
						broughtIn: 'permanent',
						maxActive: '1',
						atCap: 'block',
						endConditions: [],
					},
				];
			}
			await getItem().update(changes);
			editing = false;
			error = '';
		} finally {
			saving = false;
		}
	}

	async function browse(option: Option) {
		const config = option.companion;
		if (!config) return;
		const picker = new foundry.applications.apps.FilePicker.implementation({
			type: 'image',
			current: config.image || undefined,
			callback: (path: string) => {
				config.image = path;
			},
		});
		await picker.browse();
	}

	return {
		get stored() {
			return stored;
		},
		get supported() {
			return supported;
		},
		get editing() {
			return editing;
		},
		get saving() {
			return saving;
		},
		get rows() {
			return rows;
		},
		get error() {
			return error ? localize(`${TEXT}.${error}`) : '';
		},
		get kind() {
			return kind;
		},
		get addSummon() {
			return addSummon;
		},
		add,
		edit,
		save,
		addGrant,
		browse,
		grants,
		cancel() {
			editing = false;
		},
	};
}
