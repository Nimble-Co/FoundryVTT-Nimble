import type { SummonHeals } from '#utils/summons/activeSummons.js';

export interface SummonHealMeterProps {
	heals: SummonHeals | null;
	expanded?: boolean;
}
