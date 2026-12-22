/**
 * Shared primitives for the live-Foundry integration suite. Everything here
 * operates on the live page globals (game/canvas/document classes); nothing
 * is imported from src/, so the helpers exercise the built system bundle.
 */

const GRID_SIZE = 100;

const settle = (ms = 600) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Poll until `predicate` is true. Reaction execution, expiry hooks, and mark
 * writes are all fire-and-forget chains, so polling beats fixed sleeps.
 */
async function waitFor(
	predicate: () => boolean,
	label: string,
	{ timeout = 10_000, interval = 200 }: { timeout?: number; interval?: number } = {},
): Promise<void> {
	const deadline = Date.now() + timeout;
	while (Date.now() < deadline) {
		if (predicate()) return;
		await settle(interval);
	}
	if (predicate()) return;
	throw new Error(`Timed out waiting for ${label}`);
}

/** Run a flow that posts to chat and return the first new message of `type`. */
async function messageFromFlow(type: string, flow: () => Promise<unknown>) {
	const before = new Set(game.messages.contents.map((message) => message.id));
	await flow();
	await settle(800);
	return game.messages.contents.find((message) => !before.has(message.id) && message.type === type);
}

/** Import a compendium document matching `predicate` as an embedded item. */
async function importPackItem(
	actor: Actor,
	packName: string,
	predicate: (entry: any) => boolean,
	indexFields: string[] = ['system.activation.template'],
) {
	const pack = game.packs.get(`${game.system.id}.${packName}`)!;
	const index = await pack.getIndex({ fields: indexFields });
	const entry = index.contents.find(predicate);
	if (!entry) throw new Error(`${packName} has no document matching the predicate`);
	const doc = (await pack.getDocument(entry._id))!;
	const [item] = await actor.createEmbeddedDocuments('Item', [doc.toObject() as Item.CreateData]);
	return item!;
}

/**
 * Create a square-grid scene and make it the viewed canvas. Token-driven
 * tests need real placeables, which only exist for the viewed scene.
 */
async function createViewedTestScene(name: string): Promise<Scene> {
	const scene = (await Scene.create({
		name,
		width: 4000,
		height: 3000,
		grid: { type: CONST.GRID_TYPES.SQUARE, size: GRID_SIZE, distance: 1, units: 'spaces' },
	}))!;
	await scene.view();
	await waitFor(
		() => !!canvas?.ready && canvas.scene?.id === scene.id,
		`scene "${name}" to become the viewed canvas`,
	);
	await settle(800);
	return scene;
}

interface PlaceTokenSpec {
	name: string;
	actor: Actor;
	/** Grid-space coordinates (multiplied by the grid size). */
	gx: number;
	gy: number;
	disposition: number;
	/**
	 * Raw token creation defaults to `actorLink: false` (prototype defaults only
	 * apply when dragging from the sidebar), so document writes hit a synthetic
	 * token actor. Pass true when the test asserts against the base actor.
	 */
	actorLink?: boolean;
}

/** Place a token on the scene and wait for its canvas placeable to exist. */
async function placeToken(scene: Scene, spec: PlaceTokenSpec): Promise<TokenDocument> {
	const [tokenDoc] = await scene.createEmbeddedDocuments('Token', [
		{
			name: spec.name,
			actorId: spec.actor.id,
			x: spec.gx * GRID_SIZE,
			y: spec.gy * GRID_SIZE,
			disposition: spec.disposition,
			actorLink: spec.actorLink ?? false,
		} as TokenDocument.CreateData,
	]);
	await waitFor(
		() => !!canvas.tokens?.get(tokenDoc!.id!),
		`token "${spec.name}" placeable on the canvas`,
	);
	return tokenDoc!;
}

function placeableOf(tokenDoc: TokenDocument) {
	const placeable = canvas.tokens?.get(tokenDoc.id!);
	if (!placeable) throw new Error(`token "${tokenDoc.name}" has no canvas placeable`);
	return placeable;
}

/** Target a token the same way the T keybind does. */
async function targetToken(tokenDoc: TokenDocument): Promise<void> {
	placeableOf(tokenDoc).setTarget(true, { releaseOthers: true });
	await settle(200);
}

async function clearTargets(): Promise<void> {
	for (const token of [...(game.user?.targets ?? [])]) {
		token.setTarget(false, { releaseOthers: false });
	}
	await settle(200);
}

/** A feature with a single 1-target attack dealing `formula` damage. */
function attackFeatureData(
	name: string,
	{
		formula = '1d8',
		damageType = 'slashing',
		attackType = 'reach',
	}: { formula?: string; damageType?: string; attackType?: 'reach' | 'range' } = {},
) {
	return {
		name,
		type: 'feature',
		system: {
			activation: {
				cost: { type: 'action', quantity: 1 },
				targets: { attackType, count: 1 },
				effects: [
					{
						id: 'atk',
						type: 'damage',
						formula,
						damageType,
						canCrit: true,
						canMiss: true,
						parentNode: null,
						parentContext: null,
					},
				],
			},
		},
	};
}

/** A roll-less feature carrying the given rules. */
function ruleFeatureData(name: string, rules: Array<Record<string, unknown>>) {
	return { name, type: 'feature', system: { rules } };
}

function messageNode(messageId: string): HTMLElement | null {
	return document.querySelector(`#chat [data-message-id="${messageId}"]`);
}

/**
 * React to an attack card as a real DOM interaction: click the hero's button on
 * the card, pick `row` in the Defend window, tick `tickLabel` if given, and confirm.
 * The hero's button shows only in a started combat. Callers poll the document
 * state that the reaction changes.
 */
async function reactInDefendWindow(
	messageId: string,
	heroName: string,
	row: 'defend' | 'interpose',
	tickLabel?: string,
): Promise<void> {
	if (document.querySelector('input[name="defend-option"]')) {
		throw new Error('A Defend window is already open');
	}

	const heroButton = () =>
		[
			...(messageNode(messageId)?.querySelectorAll<HTMLButtonElement>('.nimble-defend__hero') ??
				[]),
		].find((button) => button.textContent?.includes(heroName));
	await waitFor(() => !!heroButton(), `the button of ${heroName} on message ${messageId}`);
	heroButton()!.click();

	const rowInput = () =>
		document.querySelector<HTMLInputElement>(`input[name="defend-option"][value^="${row}"]`);
	await waitFor(() => !!rowInput(), `the ${row} row of the Defend window`);
	const defendWindow = rowInput()!.closest('.roll-window')!;
	rowInput()!.click();

	if (tickLabel) {
		const tick = () =>
			[...defendWindow.querySelectorAll('.tick')]
				.find((label) => label.textContent?.includes(tickLabel))
				?.querySelector<HTMLInputElement>('input:enabled');
		await waitFor(() => !!tick(), `the "${tickLabel}" tick of the Defend window`);
		tick()!.click();
	}

	const confirm = () => defendWindow.querySelector<HTMLButtonElement>('.foot .btn.primary:enabled');
	await waitFor(() => !!confirm(), 'the confirm button of the Defend window');
	confirm()!.click();
	await waitFor(() => !defendWindow.isConnected, 'the Defend window to close');
}

/**
 * Create a Combat with one combatant per member. Combatant `type` must match
 * the actor's subtype ('character' combatants keep `initiative: null`;
 * everything else is zeroed by NimbleCombatant's preCreate). Callers own
 * deletion — track the returned combat's id for cleanup.
 */
async function createCombatWith(
	members: Array<{ actor: { id: string | null; type?: string } }>,
	{ start = true }: { start?: boolean } = {},
): Promise<Combat> {
	const combat = (await Combat.create({ active: true } as Combat.CreateData))!;
	await combat.createEmbeddedDocuments(
		'Combatant',
		members.map((member) => ({
			actorId: member.actor.id!,
			type: member.actor.type ?? 'character',
		})) as Combatant.CreateData[],
	);
	if (start) await combat.startCombat();
	return combat;
}

const RULE_AUTOMATION_SETTING = 'automation.applyRuleEffects';

/**
 * Any `automation.*` world toggle, read and written through the casts the
 * system uses: none of them are in fvtt-types' registered settings map. Suites
 * that depend on a toggle must snapshot and restore it.
 */
function getAutomationToggle(key: string): boolean {
	return Boolean(game.settings.get(game.system.id as 'core', key as 'rollMode'));
}

async function setAutomationToggle(key: string, value: boolean): Promise<void> {
	await game.settings.set(game.system.id as 'core', key as 'rollMode', value as never);
}

/**
 * The rule-automation world setting. This is the toggle that gates
 * ruleEventDispatch, so suites that depend on rule lifecycle events firing (or
 * not) must snapshot and restore it. Note that the health-state sync
 * (bloodied/dying status mirroring) has its own toggle and is NOT gated by
 * this setting.
 */
function getRuleAutomationEnabled(): boolean {
	return getAutomationToggle(RULE_AUTOMATION_SETTING);
}

async function setRuleAutomationEnabled(value: boolean): Promise<void> {
	await setAutomationToggle(RULE_AUTOMATION_SETTING, value);
}

/**
 * Delete world documents left by a test file: actors and scenes whose name
 * starts with `prefix`, and chat messages attributed to them. Run at the
 * start of setup (stale leftovers from a crashed run) and again in afterAll.
 */
async function purgeTestDocuments(prefix: string): Promise<void> {
	const messageIds = game.messages
		.filter((message) => {
			const alias = message.speaker?.alias ?? '';
			const actorName = (message.system as { actorName?: string })?.actorName ?? '';
			const flavor = message.flavor ?? '';
			return alias.startsWith(prefix) || actorName.startsWith(prefix) || flavor.startsWith(prefix);
		})
		.map((message) => message.id!);
	if (messageIds.length) {
		await ChatMessage.deleteDocuments(messageIds).catch((error) => console.error(error));
	}

	for (const scene of game.scenes.filter((scene) => scene.name.startsWith(prefix))) {
		await scene.delete().catch((error) => console.error(error));
	}
	for (const actor of game.actors.filter((actor) => actor.name.startsWith(prefix))) {
		await actor.delete().catch((error) => console.error(error));
	}
}

const OLD_SHEET_LABELS: Record<string, string> = {
	character: 'NIMBLE.sheets.playerCharacter',
	npc: 'NIMBLE.sheets.npc',
	soloMonster: 'NIMBLE.sheets.npc',
	minion: 'NIMBLE.sheets.npc',
};

interface OldSheet {
	rendered: boolean;
	element: HTMLElement;
	render(options?: boolean | object): Promise<unknown>;
	close(): Promise<unknown>;
}

const oldSheets = new WeakMap<object, OldSheet>();

/**
 * The old sheet of an actor. The new sheets are the default, so `actor.sheet` is not the old
 * sheet. This makes one instance of the old sheet class per actor, as the sheet selector does.
 */
function oldSheetOf(actor: { type: string }): OldSheet {
	const cached = oldSheets.get(actor);
	if (cached) return cached;
	const labelKey = OLD_SHEET_LABELS[actor.type];
	if (!labelKey) throw new Error(`no old sheet for actor type ${actor.type}`);
	const label = game.i18n.localize(labelKey);
	const entries = Object.values(
		(
			CONFIG.Actor as unknown as {
				sheetClasses: Record<
					string,
					Record<string, { label: string; cls: new (options: object) => OldSheet }>
				>;
			}
		).sheetClasses[actor.type] ?? {},
	);
	const entry = entries.find((candidate) => game.i18n.localize(candidate.label) === label);
	if (!entry) throw new Error(`no sheet labelled "${label}" for ${actor.type}`);
	const sheet = new entry.cls({ document: actor });
	oldSheets.set(actor, sheet);
	return sheet;
}

type InputStep =
	| { move: [number, number]; steps?: number }
	| { down: true; button?: 'left' | 'right' }
	| { up: true; button?: 'left' | 'right' }
	| { press: string }
	| { wait: number };

/** Sends real pointer and key input through Playwright (see the pool). */
function input(steps: InputStep[]): Promise<void> {
	return (window as unknown as { __input__(steps: InputStep[]): Promise<void> }).__input__(steps);
}

/** The centre of an element on the page. */
function centreOf(element: Element): [number, number] {
	const { x, y, width, height } = element.getBoundingClientRect();
	return [x + width / 2, y + height / 2];
}

/** A real click with the mouse at the centre of the element. */
async function realClick(element: Element): Promise<void> {
	element.scrollIntoView({ block: 'center' });
	await settle(100);
	const at = centreOf(element);
	await input([{ move: at }, { down: true }, { up: true }]);
	await settle(300);
}

/**
 * A real drag of a token to a point on the canvas. A slow page turns a short first move into a
 * long press, so the first move is 25 px in one step.
 */
async function realDrag(tokenDoc: TokenDocument, to: { x: number; y: number }): Promise<void> {
	const token = placeableOf(tokenDoc);
	token.control({ releaseOthers: true });
	const toScreen = (point: { x: number; y: number }): [number, number] => {
		const { x, y } = canvas.clientCoordinatesFromCanvas(point);
		return [x, y];
	};
	const from = toScreen(token.center);
	const end = toScreen(to);
	await input([
		{ move: [from[0] + 40, from[1] + 40] },
		{ move: from },
		{ wait: 200 },
		{ down: true },
		{ move: [from[0] + 25, from[1]] },
		{ move: end, steps: 12 },
		{ wait: 200 },
		{ up: true },
	]);
	await settle(800);
}

export {
	attackFeatureData,
	clearTargets,
	createCombatWith,
	createViewedTestScene,
	getAutomationToggle,
	getRuleAutomationEnabled,
	GRID_SIZE,
	input,
	importPackItem,
	messageFromFlow,
	messageNode,
	oldSheetOf,
	placeableOf,
	placeToken,
	purgeTestDocuments,
	reactInDefendWindow,
	realClick,
	realDrag,
	ruleFeatureData,
	setAutomationToggle,
	setRuleAutomationEnabled,
	settle,
	targetToken,
	waitFor,
};
