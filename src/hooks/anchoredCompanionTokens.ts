import { SYSTEM_ID } from '#system';
import { activeSummonsOf } from '#utils/summons/activeSummons.js';
import { summonImageOf } from '#utils/summons/summonImage.js';

const ANCHORED_COMPANION_KEY = '_nimbleAnchoredCompanion';

interface AnchoredSprite extends PIXI.Container {
	frame?: PIXI.Graphics;
	art?: PIXI.Sprite;
}

interface TokenWithCompanion extends Token {
	[ANCHORED_COMPANION_KEY]?: AnchoredSprite | null;
}

type FlagReader = { getFlag?(scope: string, key: string): unknown } | null;

function imageOf(uuid: string): string | null {
	if (!uuid) return null;
	const document = fromUuidSync(uuid) as { img?: string | null } | null;
	const img = document?.img ?? '';
	return img.length > 0 ? img : null;
}

/** The badge for the first anchored summon in play: the hero's choice, then the creature or feature art. */
function anchoredArtOf(token: TokenWithCompanion): string | null {
	const actor = token.actor as FlagReader;
	if (!actor) return null;

	const anchored = activeSummonsOf(actor).find((summon) => summon.presence === 'anchored');
	if (!anchored) return null;

	return (
		summonImageOf(actor.getFlag?.(SYSTEM_ID, 'summonImages'), anchored.summonIdentifier) ??
		imageOf(anchored.creatureUuid) ??
		imageOf(anchored.sourceUuid)
	);
}

function removeAnchoredCompanion(token: TokenWithCompanion): void {
	const sprite = token[ANCHORED_COMPANION_KEY];
	if (!sprite) return;

	sprite.parent?.removeChild(sprite);
	sprite.destroy({ children: true });
	token[ANCHORED_COMPANION_KEY] = null;
}

function ensureAnchoredCompanion(token: TokenWithCompanion): AnchoredSprite {
	const existing = token[ANCHORED_COMPANION_KEY];
	if (existing) return existing;

	const sprite = new PIXI.Container() as AnchoredSprite;
	sprite.eventMode = 'none';
	// Under the turn badge, which sits at 1010, so the two never fight for the same corner.
	sprite.zIndex = 1000;

	const frame = new PIXI.Graphics();
	const art = new PIXI.Sprite();
	sprite.frame = frame;
	sprite.art = art;
	sprite.addChild(frame);
	sprite.addChild(art);
	token.addChild(sprite);
	token[ANCHORED_COMPANION_KEY] = sprite;

	return sprite;
}

/**
 * Draws the companion at half scale, pinned to the bottom-right of its summoner.
 *
 * It is drawn on the summoner's token rather than placed on the grid, so it claims no square and
 * cannot collide when the summoner is surrounded. Reach and targeting still resolve from the
 * summoner: this is presentation, not a position.
 */
function styleAnchoredCompanion(token: TokenWithCompanion, sprite: AnchoredSprite, img: string) {
	const { art, frame } = sprite;
	if (!art || !frame) return;

	const tokenWidth = Math.max(1, Number(token.w ?? 1));
	const size = Math.round(tokenWidth * 0.45);
	const x = tokenWidth - size * 0.75;
	const y = Math.max(1, Number(token.h ?? 1)) - size * 0.75;

	if (art.texture?.baseTexture?.resource?.src !== img) {
		art.texture = PIXI.Texture.from(img);
	}
	art.width = size;
	art.height = size;
	art.position.set(x, y);

	frame.clear();
	frame.lineStyle(Math.max(1, Math.round(size * 0.08)), 0xd9a441, 1);
	frame.beginFill(0x1a1a22, 0.85);
	frame.drawCircle(x + size / 2, y + size / 2, size / 2 + 1);
	frame.endFill();
}

function refreshAnchoredCompanion(token: TokenWithCompanion): void {
	const img = anchoredArtOf(token);
	if (!img) {
		removeAnchoredCompanion(token);
		return;
	}

	styleAnchoredCompanion(token, ensureAnchoredCompanion(token), img);
}

function refreshAllAnchoredCompanions(): void {
	if (!canvas?.tokens) return;
	for (const token of canvas.tokens.placeables) {
		refreshAnchoredCompanion(token as TokenWithCompanion);
	}
}

function clearAllAnchoredCompanions(): void {
	if (!canvas?.tokens) return;
	for (const token of canvas.tokens.placeables) {
		removeAnchoredCompanion(token as TokenWithCompanion);
	}
}

let registered = false;

export default function registerAnchoredCompanionTokens(): void {
	if (registered) return;
	registered = true;

	Hooks.on('canvasReady', refreshAllAnchoredCompanions);
	Hooks.on('canvasTearDown', clearAllAnchoredCompanions);
	Hooks.on('refreshToken', (token: Token) => {
		refreshAnchoredCompanion(token as TokenWithCompanion);
	});
	// A summon starting or ending is an actor flag change, not a token one.
	Hooks.on('updateActor', refreshAllAnchoredCompanions);

	if (typeof canvas !== 'undefined' && canvas?.ready) refreshAllAnchoredCompanions();
}
