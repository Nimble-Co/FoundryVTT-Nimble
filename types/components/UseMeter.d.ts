import type { OptionUses } from '#utils/summons/activeSummons.js';

export interface UseMeterProps {
	uses: OptionUses | null;
	label?: string;
	expanded?: boolean;
}
