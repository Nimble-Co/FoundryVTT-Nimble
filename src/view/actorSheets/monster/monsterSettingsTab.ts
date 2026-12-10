import { COIN_ABBREVIATION, COIN_DENOMINATIONS } from '#utils/coins.ts';
import type { MonsterIntent, MonsterSettingsFlag } from './monsterIntent.ts';
import type { MonsterActorLike, MonsterSheetContext } from './monsterSource.ts';

const SET = 'NIMBLE.actorSheet.monster.settings';

/** The intent that saves a new value of a setting. */
type SetIntent<T> = (value: T) => MonsterIntent;

export type MonsterSetting =
	| { kind: 'value'; id: string; label: string; value: string }
	| {
			kind: 'check';
			id: string;
			label: string;
			hint?: string;
			on: boolean;
			intent: SetIntent<boolean>;
	  }
	| {
			kind: 'number';
			id: string;
			label: string;
			hint?: string;
			value: number;
			min?: number;
			intent: SetIntent<number>;
	  };

export interface MonsterSettingsGroup {
	id: string;
	label: string;
	/** one help line for a group of values */
	hint?: string;
	settings: MonsterSetting[];
}

export interface MonsterSettingsTabView {
	groups: MonsterSettingsGroup[];
}

const flag =
	(name: MonsterSettingsFlag) =>
	(value: boolean | number): MonsterIntent => ({ kind: 'setFlag', flag: name, value });

/** The Settings tab: what the monster is (read only), the image settings, item macros and coins. */
export function monsterSettingsTab(
	actor: MonsterActorLike,
	context: MonsterSheetContext,
): MonsterSettingsTabView {
	const { localize, format } = context;
	const { flags, system } = actor;
	const label = (key: string) => localize(`${SET}.${key}`);
	const group = (id: string, settings: MonsterSetting[]): MonsterSettingsGroup => ({
		id,
		label: label(`groups.${id}`),
		settings,
	});
	/** a group whose settings each have a help line */
	const helped = (id: string, settings: MonsterSetting[]): MonsterSettingsGroup =>
		group(
			id,
			settings.map((setting) =>
				setting.kind === 'value' ? setting : { ...setting, hint: label(`hints.${setting.id}`) },
			),
		);
	const value = (id: string, text: string): MonsterSetting => ({
		kind: 'value',
		id,
		label: label(id),
		value: text,
	});

	const companion = (): MonsterSettingsGroup[] => {
		if (actor.type !== 'companion') return [];
		const { attributes, details } = system;
		return [
			{
				...helped('companion', [
					value('companionKind', label(`kinds.${details.kind ?? 'adventuringCompanion'}`)),
					{
						kind: 'number',
						id: 'hpPerLevel',
						label: label('hpPerLevel'),
						value: attributes.hpPerLevel ?? 0,
						min: 0,
						intent: (amount: number) => ({
							kind: 'setCompanionField',
							field: 'hpPerLevel',
							value: amount,
						}),
					},
					{
						kind: 'number',
						id: 'woundsMax',
						label: label('woundsMax'),
						value: attributes.wounds?.max ?? 0,
						min: 1,
						intent: (amount: number) => ({
							kind: 'setCompanionField',
							field: 'woundsMax',
							value: amount,
						}),
					},
				]),
				hint: label('hints.companion'),
			},
		];
	};

	return {
		groups: [
			{
				...group('monster', [
					value('monsterType', localize(`TYPES.Actor.${actor.type}`)),
					value('level', system.details.level),
					value('size', context.labels.sizes[system.attributes.sizeCategory] ?? ''),
					value('creatureType', system.details.creatureType),
				]),
				hint: label('hints.monster'),
			},
			...companion(),
			helped('image', [
				{
					kind: 'number',
					id: 'imageX',
					label: label('imageX'),
					value: flags.actorImageXOffset ?? 0,
					intent: flag('actorImageXOffset'),
				},
				{
					kind: 'number',
					id: 'imageY',
					label: label('imageY'),
					value: flags.actorImageYOffset ?? 0,
					intent: flag('actorImageYOffset'),
				},
				{
					kind: 'number',
					id: 'imageScale',
					label: label('imageScale'),
					value: flags.actorImageScale ?? 100,
					intent: flag('actorImageScale'),
				},
			]),
			helped('items', [
				{
					kind: 'check',
					id: 'runMacros',
					label: label('runMacros'),
					on: flags.automaticallyExecuteAvailableMacros !== false,
					intent: flag('automaticallyExecuteAvailableMacros'),
				},
			]),
			{
				...group(
					'coins',
					COIN_DENOMINATIONS.map((coin) => ({
						kind: 'number',
						id: `coin-${coin}`,
						label: format(`${SET}.coin`, {
							coin: localize(COIN_ABBREVIATION[coin]),
						}),
						value: Number(system.currency[coin] ?? 0),
						min: 0,
						intent: (amount: number): MonsterIntent => ({
							kind: 'setCurrency',
							coin,
							value: amount,
						}),
					})),
				),
				hint: label('hints.coins'),
			},
		],
	};
}
