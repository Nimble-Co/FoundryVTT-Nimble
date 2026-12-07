import type { HeroPerform } from '#view/actorSheets/hero/heroIntent.ts';
import type { HeroRowView } from '#view/actorSheets/hero/heroRows.ts';
import type { SheetUiState } from '#view/actorSheets/shared/sheetUiState.ts';
import type { UnusableGroupView } from '#view/actorSheets/shared/unusableGroup.ts';

export interface HeroUnusableGroupProps {
	/** null: nothing in the tab is Unusable, and nothing shows */
	group: UnusableGroupView<HeroRowView> | null;
	ui: SheetUiState;
	perform: HeroPerform;
	/** the rows flow in columns about 300 px wide, as in the tab above */
	flow?: boolean;
}
