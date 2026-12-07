const ChargeUiConfig = {
	unknownItemLocalizationKey: 'NIMBLE.charges.unknownItem',
	defaultPoolIcon: 'fa-solid fa-bolt',
	defaultRecoveryIcon: 'fa-solid fa-battery-half',
	recoveryTriggerLocalizationKeys: {
		safeRest: 'NIMBLE.restTypes.safeRest',
		fieldRest: 'NIMBLE.restTypes.fieldRest',
		onHit: 'NIMBLE.activationEffects.onHit',
		onCriticalHit: 'NIMBLE.activationEffects.onCriticalHit',
		encounterStart: 'NIMBLE.charges.recoveryTrigger.encounterStart',
		encounterEnd: 'NIMBLE.charges.recoveryTrigger.encounterEnd',
		onInitiativeRolled: 'NIMBLE.charges.recoveryTrigger.onInitiativeRolled',
		onWound: 'NIMBLE.charges.recoveryTrigger.onWound',
		onHealed: 'NIMBLE.charges.recoveryTrigger.onHealed',
		onTurnStart: 'NIMBLE.charges.recoveryTrigger.onTurnStart',
		onTurnEnd: 'NIMBLE.charges.recoveryTrigger.onTurnEnd',
		onAnyTurnStart: 'NIMBLE.charges.recoveryTrigger.onAnyTurnStart',
		onRoundStart: 'NIMBLE.charges.recoveryTrigger.onRoundStart',
		onKill: 'NIMBLE.charges.recoveryTrigger.onKill',
		onEnemyKill: 'NIMBLE.charges.recoveryTrigger.onEnemyKill',
		onCritOrKill: 'NIMBLE.charges.recoveryTrigger.onCritOrKill',
		onBloodied: 'NIMBLE.charges.recoveryTrigger.onBloodied',
		onMarkedDeath: 'NIMBLE.charges.recoveryTrigger.onMarkedDeath',
	},
	recoveryModeLocalizationKeys: {
		add: 'NIMBLE.charges.recoveryMode.add',
		set: 'NIMBLE.charges.recoveryMode.set',
		refresh: 'NIMBLE.charges.recoveryMode.refresh',
	},
} as const;

export { ChargeUiConfig };
