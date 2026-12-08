import type { MonsterPerform } from '#view/actorSheets/monster/monsterIntent.ts';
import type { EndActorTransformView } from '#view/actorSheets/shared/actorTransformView.ts';

export interface MonsterEndActorTransformProps {
	view: EndActorTransformView;
	perform: MonsterPerform;
	/** an icon, for the narrow header */
	compact?: boolean;
}
