import summonCreature, { type SummonRequest } from './summonCreature.js';
import type { SummonRules } from './summonRules.js';

type TokenRule = SummonRules & {
	type: string;
	disabled?: boolean;
	creatureUuid: string;
	identifier: string;
};

/** A triggered summon grants its own count, independent of the referenced spell's casting cap. */
export async function grantTokenSummons(
	owner: SummonRequest['summoner'],
	uuid: string,
	count: number,
	origin: NonNullable<SummonRequest['deferPlacement']>['origin'],
	fallbackName: string,
): Promise<void> {
	const item = (await fromUuid(uuid)) as {
		name?: string;
		img?: string;
		system?: { rules?: TokenRule[] };
	} | null;
	const rules = item?.system?.rules?.filter(
		(rule) => rule.type === 'summon' && !rule.disabled && rule.presence === 'token',
	);
	if (!item || rules?.length !== 1 || !rules[0].creatureUuid) {
		ui.notifications?.warn('NIMBLE.summons.noRule', { localize: true });
		return;
	}
	const rule = rules[0];
	const source = item.name ?? fallbackName;

	const definition = {
		identifier: rule.identifier,
		source,
		sourceId: '',
		sourceImg: item.img ?? '',
		creatureUuid: rule.creatureUuid,
		resolvedMax: null,
		rules: rule,
	};
	for (let index = 0; index < count; index++) {
		await summonCreature({
			summoner: owner,
			definition,
			sourceUuid: uuid,
			sourceName: source,
			count: 1,
			deferPlacement: { origin },
		});
	}
}
