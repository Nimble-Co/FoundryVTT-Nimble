import { rulesOfType } from '#utils/actor/actorRules.js';
import { isRuleAutomationEnabled } from '../../settings/automationSettings.js';

/**
 * The options of a normal use of the item, made free by the first Use an Item for Free rule that
 * makes it free now. Options that are already free stay as they are.
 */
export function withFreeNormalUse<Options extends Record<string, unknown>>(
	actor: { rules?: unknown },
	item: unknown,
	options: Options,
): Options {
	if (options.free || !item || !isRuleAutomationEnabled()) return options;
	for (const rule of rulesOfType(actor, 'useItemFree')) {
		const normal = rule.freeNormalUse(item as never);
		if (!normal) continue;
		return { ...options, free: normal.free, ...(normal.noTempHp ? { noTempHp: true } : {}) };
	}
	return options;
}
