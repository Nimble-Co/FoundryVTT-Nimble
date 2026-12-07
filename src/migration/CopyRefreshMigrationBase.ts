import { CompendiumCopyRefresh, type CopyRefreshRow } from './compendiumCopyRefresh.js';
import { MigrationBase, type MigrationContext, type MigrationKind } from './MigrationBase.js';

/**
 * A Content Migration that is a table of rows: each changed pack document, with the old value at
 * each changed path. A copy that still holds the old value takes the installed pack's value. A
 * subclass that does more calls `super` in the hook it overrides. ADR 0008.
 */
abstract class CopyRefreshMigrationBase extends MigrationBase {
	override readonly kind: MigrationKind = 'content';

	protected abstract readonly rows: CopyRefreshRow[];

	#refresh?: CompendiumCopyRefresh;

	protected get copyRefresh(): CompendiumCopyRefresh {
		this.#refresh ??= new CompendiumCopyRefresh(this.rows);
		return this.#refresh;
	}

	override async updateActor(source: any, context?: MigrationContext): Promise<void> {
		await this.copyRefresh.refresh(source, context);
	}

	override async updateItem(source: any, _parent?: any, context?: MigrationContext): Promise<void> {
		await this.copyRefresh.refresh(source, context);
	}
}

export { CopyRefreshMigrationBase };
