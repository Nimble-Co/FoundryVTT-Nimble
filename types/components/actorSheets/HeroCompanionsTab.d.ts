import type { HeroCompanionsTabView } from '#view/actorSheets/hero/heroCompanionsTab.ts';
import type { HeroPerform } from '#view/actorSheets/hero/heroIntent.ts';
import type { SheetUiState } from '#view/actorSheets/shared/sheetUiState.ts';

export interface HeroCompanionsTabProps {
	view: HeroCompanionsTabView;
	ui: SheetUiState;
	perform: HeroPerform;
}
