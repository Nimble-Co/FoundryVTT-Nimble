/** One cast in play, as the sheet reads it. */
export interface ActiveSummonLike {
	id: string;
	summonIdentifier: string;
	/** the item that was used */
	sourceName: string;
	creatureName: string;
	creatureImg: string;
	/** how many of the creature this cast still has out */
	count: number;
	sceneId: string;
	sceneName: string;
	/** the cast stands on the scene the user is looking at */
	onThisScene: boolean;
}
