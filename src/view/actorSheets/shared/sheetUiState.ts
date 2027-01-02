/** What outside code asks the sheet to show: the macro deep link, a spend request, drop feedback. */
export interface RevealRequest {
	tab: string;
	rowId?: string;
	step?: 'choice';
	flash?: boolean;
}

/** The `actionsGroup` that shows every group of the Actions tab. */
export const ALL_ACTIONS = 'all';

/** The state of a sheet that is not on the actor. It lives on the Application, so it exists before mount. */
export interface SheetUiState {
	tab: string;
	editing: boolean;
	/** ids of the rows that show their text */
	openRows: string[];
	/** ids of the groups that start closed and are open now: the Unusable group of each tab */
	openGroups: string[];
	/** ids of the rows that hide their text, on a sheet where the text starts open */
	closedRows: string[];
	/** the cards of the sheet start with their text open; off, they start closed and `openRows` lists the open ones */
	cardsStartOpen: boolean;
	/** id of the row whose choice step is open */
	choiceStep: string | null;
	/** id of the ConfirmBar that asks now */
	confirm: string | null;
	/** the Actions tab: `ALL_ACTIONS`, or the id of the one group to show */
	actionsGroup: string;
	/** the Inventory tab is showing the party inventory */
	partyInventory: boolean;
	/** the Features tab is showing the companions */
	featuresCompanions: boolean;
	/** id of the row whose move menu is open */
	menuRowId: string | null;
	/** a new serial flashes the row again */
	flash: { rowId: string; serial: number } | null;
}

export function createSheetUiState(tab: string): SheetUiState {
	return {
		tab,
		editing: false,
		openRows: [],
		openGroups: [],
		closedRows: [],
		cardsStartOpen: true,
		choiceStep: null,
		confirm: null,
		actionsGroup: ALL_ACTIONS,
		partyInventory: false,
		featuresCompanions: false,
		menuRowId: null,
		flash: null,
	};
}

export function revealIn(ui: SheetUiState, request: RevealRequest): void {
	ui.tab = request.tab;
	ui.confirm = null;
	// A choice step keeps the picked group, since a click on a feature that spends dice opens its step through here.
	if (request.tab === 'actions' && request.step !== 'choice') ui.actionsGroup = ALL_ACTIONS;
	if (!request.rowId) return;
	if (request.step === 'choice') ui.choiceStep = request.rowId;
	if (request.flash) ui.flash = { rowId: request.rowId, serial: (ui.flash?.serial ?? 0) + 1 };
}

/** Components change the UI state only here: a nested component that writes to an unbound prop gets a Svelte ownership warning. */

export function showTab(ui: SheetUiState, tab: string): void {
	ui.tab = tab;
	ui.confirm = null;
	ui.menuRowId = null;
}

/** The ids of the two ConfirmBars of a row: before it acts, and before it is removed. */
export const askIdOf = (rowId: string) => `ask:${rowId}`;
export const removeIdOf = (rowId: string) => `remove:${rowId}`;

/** Closes the choice step and the ConfirmBar of a row that the group hides, and any row menu. The other questions stay open. */
export function setActionsGroup(ui: SheetUiState, group: string, hiddenRows: string[]): void {
	ui.actionsGroup = group;
	ui.menuRowId = null;
	if (ui.choiceStep && hiddenRows.includes(ui.choiceStep)) ui.choiceStep = null;
	if (hiddenRows.some((id) => ui.confirm === askIdOf(id) || ui.confirm === removeIdOf(id)))
		ui.confirm = null;
}

export function setPartyInventory(ui: SheetUiState, party: boolean): void {
	ui.partyInventory = party;
	ui.confirm = null;
	ui.menuRowId = null;
}

export function setFeaturesCompanions(ui: SheetUiState, companions: boolean): void {
	ui.featuresCompanions = companions;
	ui.confirm = null;
	ui.menuRowId = null;
}

export function setMenuRow(ui: SheetUiState, rowId: string | null): void {
	ui.menuRowId = rowId;
}

export function setEditing(ui: SheetUiState, editing: boolean): void {
	ui.editing = editing;
	ui.confirm = null;
}

export function askConfirm(ui: SheetUiState, confirmId: string): void {
	ui.confirm = confirmId;
}

export function closeConfirm(ui: SheetUiState): void {
	ui.confirm = null;
}

export function toggleRow(ui: SheetUiState, rowId: string): void {
	ui.openRows = ui.openRows.includes(rowId)
		? ui.openRows.filter((id) => id !== rowId)
		: [...ui.openRows, rowId];
}

export function toggleGroup(ui: SheetUiState, groupId: string): void {
	ui.openGroups = ui.openGroups.includes(groupId)
		? ui.openGroups.filter((id) => id !== groupId)
		: [...ui.openGroups, groupId];
}

/** Replaces the list of open rows, for Expand all and Collapse all. */
export function setOpenRows(ui: SheetUiState, rowIds: string[]): void {
	ui.openRows = [...rowIds];
}

export function toggleClosedRow(ui: SheetUiState, rowId: string): void {
	ui.closedRows = ui.closedRows.includes(rowId)
		? ui.closedRows.filter((id) => id !== rowId)
		: [...ui.closedRows, rowId];
}

/** A card shows its text: with `cardsStartOpen`, unless it is closed; without, only when it is opened. */
export function isCardOpen(ui: SheetUiState, rowId: string): boolean {
	return ui.cardsStartOpen ? !ui.closedRows.includes(rowId) : ui.openRows.includes(rowId);
}

export function toggleCard(ui: SheetUiState, rowId: string): void {
	if (ui.cardsStartOpen) toggleClosedRow(ui, rowId);
	else toggleRow(ui, rowId);
}

/** Expand all and Collapse all of the cards. The rows of other tabs keep their state. */
export function setCardsOpen(ui: SheetUiState, rowIds: string[], open: boolean): void {
	const list = ui.cardsStartOpen ? 'closedRows' : 'openRows';
	const others = ui[list].filter((id) => !rowIds.includes(id));
	ui[list] = open === ui.cardsStartOpen ? others : [...others, ...rowIds];
}

/** Cards start open or closed. A change forgets the cards that were opened or closed by hand. */
export function setCardsStartOpen(ui: SheetUiState, startOpen: boolean): void {
	if (ui.cardsStartOpen === startOpen) return;
	ui.cardsStartOpen = startOpen;
	ui.openRows = [];
	ui.closedRows = [];
}

export function toggleChoice(ui: SheetUiState, rowId: string): void {
	ui.choiceStep = ui.choiceStep === rowId ? null : rowId;
	ui.confirm = null;
}

export function closeChoice(ui: SheetUiState): void {
	ui.choiceStep = null;
}
