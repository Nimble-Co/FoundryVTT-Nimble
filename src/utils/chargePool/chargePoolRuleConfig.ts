import { SYSTEM_ID } from '#system';

const ChargePoolRuleConfig = {
	scopes: ['item', 'actor'],
	dieSizes: ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'],
	initialModes: ['max', 'zero'],
	costModes: ['fixed', 'variable'],
	spentOn: ['use', 'grantedSpells'],
	recoveryTriggers: [
		'safeRest',
		'fieldRest',
		'onHit',
		'onCriticalHit',
		'encounterStart',
		'encounterEnd',
		'onWound',
		'onHealed',
		'onTurnStart',
		'onTurnEnd',
		'onAnyTurnStart',
		'onRoundStart',
		'onKill',
		'onEnemyKill',
		'onCritOrKill',
		'onBloodied',
		'onInitiativeRolled',
		'onMarkedDeath',
	],
	recoveryModes: ['add', 'set', 'refresh'],
	restTypes: ['safe', 'field'],
	encounterTriggerTypes: ['encounterStart', 'encounterEnd'] as const,
	flagScope: SYSTEM_ID,
	flagKey: 'chargePools',
	flagPath: `flags.${SYSTEM_ID}.chargePools`,
} as const;

export { ChargePoolRuleConfig };
