import { currentForm, type FormHolder } from './currentForm.js';

export interface HpActor extends FormHolder {
	system: { attributes: { hp?: { max: number } } };
}

/** A Form with its own HP gives the maximum, before the tags and the health states read it. */
export function applyFormMaxHp(actor: HpActor): void {
	const maxHp = currentForm(actor)?.maxHp;
	if (maxHp == null) return;
	const { hp } = actor.system.attributes;
	if (hp) hp.max = maxHp;
}
