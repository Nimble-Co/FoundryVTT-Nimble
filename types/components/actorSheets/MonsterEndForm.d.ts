import type { MonsterPerform } from '#view/actorSheets/monster/monsterIntent.ts';
import type { EndFormView } from '#view/actorSheets/shared/formView.ts';

export interface MonsterEndFormProps {
	view: EndFormView;
	perform: MonsterPerform;
	/** an icon, for the narrow header */
	compact?: boolean;
}
