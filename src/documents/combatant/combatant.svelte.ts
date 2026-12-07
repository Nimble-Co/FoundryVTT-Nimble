import { createSubscriber } from 'svelte/reactivity';
import { initiativeRollLock } from '../../utils/combat/initiativeRollLock.js';
import { settledTokenImage } from '../../utils/tokens/settledTokenImage.js';

function getRequestedInitiativeRollLockData(
	changes: Record<string, unknown>,
): ReturnType<typeof initiativeRollLock.get> | null | undefined {
	const nextLock =
		changes[initiativeRollLock.path] ?? foundry.utils.getProperty(changes, initiativeRollLock.path);
	if (nextLock === undefined) return undefined;
	if (nextLock === null) return null;

	// Build a synthetic flag-bearing object keyed by the lock's own path so it
	// stays consistent with the installed system id (stable vs dev).
	const synthetic: { flags?: Record<string, unknown> } = {};
	foundry.utils.setProperty(synthetic, initiativeRollLock.path, nextLock);
	return initiativeRollLock.get(synthetic);
}

type FollowedToken = Parameters<typeof settledTokenImage>[0] & {
	name: string;
	_source: { name: string };
};

export class NimbleCombatant extends Combatant {
	/** Core keeps the thumbnail of a video here. */
	declare _thumb?: string;

	#subscribe: any;

	constructor(data, context) {
		super(data, context);

		this.#subscribe = createSubscriber((update) => {
			const updateCombatantHook = Hooks.on('updateCombatant', (triggeringDocument, _, { diff }) => {
				if (diff === false) return;

				if (triggeringDocument._id === this.id) update();
			});

			return () => {
				Hooks.off('updateCombatant', updateCombatantHook);
			};
		});
	}

	get reactive() {
		this.#subscribe();

		return this;
	}

	override prepareDerivedData(): void {
		// This loads the actor of an unlinked token, whose effects can change the token.
		const { actor } = this;
		const token = this.token as FollowedToken | null;
		// An older combatant has a stored copy of these, which is not a choice of the GM.
		const followsName = !!token && (!this.name || this.name === token._source.name);
		const followsImage = !!token && (!this.img || this.img === token._source.texture.src);
		super.prepareDerivedData();
		if (followsName) this.name = token.name;
		if (!followsImage) return;
		const img = settledTokenImage(token);
		// Core makes a thumbnail of a video.
		this._videoSrc = foundry.helpers.media.VideoHelper.hasVideoExtension(img) ? img : null;
		this.img = (this._videoSrc ? undefined : img || actor?.img) as typeof this.img;
	}

	/** Takes the image and the name that the token has now. */
	followToken(): void {
		const { _videoSrc } = this;
		this.img = this._source.img;
		this.name = this._source.name;
		this.prepareDerivedData();
		if (this._videoSrc !== _videoSrc) this._thumb = undefined;
	}

	override async _preCreate(data, _options, _userId) {
		if (data.type === 'character') return;

		this.updateSource({ initiative: 0 });
	}

	override getInitiativeRoll(
		formula: string | undefined,
		rollOptions: Record<string, string | number | boolean> = {},
	) {
		const { actor } = this;

		const initiativeFormula =
			formula ??
			(
				actor as object as {
					_getInitiativeFormula?(opts: Record<string, string | number | boolean>): string;
				}
			)?._getInitiativeFormula?.(rollOptions) ??
			'0';

		const rollData = actor?.getRollData() || {};
		return Roll.create(initiativeFormula, rollData);
	}

	override async rollInitiative(
		formula: undefined | string,
		rollOptions: Record<string, any> = {},
	): Promise<this | undefined> {
		const roll = this.getInitiativeRoll(formula, rollOptions);
		await roll.evaluate();

		return this.update({ initiative: roll.total ?? 0 });
	}

	override async _preUpdate(changes, options, user) {
		const changesAsRecord = changes as Record<string, unknown>;
		const currentLock = initiativeRollLock.get(this);
		const requestedLock = getRequestedInitiativeRollLockData(changesAsRecord);

		if (
			currentLock &&
			!initiativeRollLock.isStale(currentLock) &&
			requestedLock !== undefined &&
			requestedLock !== null &&
			requestedLock?.requestId !== currentLock.requestId
		) {
			return false;
		}

		if (typeof super._preUpdate !== 'function') return true;
		return super._preUpdate(changes, options, user);
	}
}
