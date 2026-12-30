import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import type { CopyRefreshRow } from '../compendiumCopyRefresh.js';
import type { MigrationContext } from '../MigrationBase.js';

/**
 * Each attack with a wrong damage formula, by the id of its damage step: an attack inside a monster
 * has no compendium id.
 */
const DAMAGE_FORMULAS: Record<string, { old: string; new: string }> = {
	// Azriel, Lord of Pain & Flame: Doom Sword
	'3NUDujUa2TRwbSEz': { old: '3d12', new: '3d12+10' },
	// Ravager of the Lowlands: Ravage
	NoaOWOqHmyAoXPS8: { old: '1d20+20', new: '1d12+20' },
	// Briarbane Rootbreaker: Slam
	kpQKH3SkVbFBI2Ya: { old: '3d6', new: '3d6+6' },
};

/** Gives existing copies the GM's Guide damage of three monster attacks and the HP of Glabrezu. */
class Migration122MonsterValues extends CopyRefreshMigrationBase {
	static override readonly version = 122;

	override readonly version = Migration122MonsterValues.version;

	override readonly title = 'Damage and HP of four monsters';

	protected override readonly rows: CopyRefreshRow[] = [
		{
			snapshotId: 'Compendium.nimble.nimble-monsters.Actor.nopp2DKrd9uK67B7',
			name: 'Glabrezu',
			type: 'npc',
			old: { 'system.attributes.hp.max': 140 },
		},
	];

	override async updateActor(source: any, context?: MigrationContext): Promise<void> {
		const oldMax = source.system?.attributes?.hp?.max;
		await super.updateActor(source, context);
		const hp = source.system?.attributes?.hp;
		// A wounded Glabrezu keeps its current HP, up to the new maximum.
		if (hp && hp.max !== oldMax && hp.value > hp.max) hp.value = hp.max;
	}

	override async updateItem(source: any, parent?: any, context?: MigrationContext): Promise<void> {
		await super.updateItem(source, parent, context);
		const effects = source.system?.activation?.effects;
		if (!Array.isArray(effects)) return;
		for (const [index, effect] of effects.entries()) {
			const formula = DAMAGE_FORMULAS[effect?.id];
			if (!formula || effect.formula === formula.new) continue;
			if (effect.formula === formula.old) effect.formula = formula.new;
			else context?.gmEdited?.(source, [`system.activation.effects.${index}.formula`]);
		}
	}
}

export { Migration122MonsterValues };
