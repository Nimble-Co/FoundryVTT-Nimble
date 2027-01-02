import type { OnlyCostOption } from '#types/components/LevelUpSpellCard.d.ts';
import type { SpellCostActorLike } from '#types/spellCost.d.ts';
import type { SpellIndex, SpellIndexEntry } from '#utils/spell/getSpells.js';
import type {
	SchoolSelectionGroup,
	SpellSelectionGroup,
} from '../../src/view/dialogs/characterCreation/types.js';
import type { SpellRemovalEntry } from '../../src/view/dialogs/spellGrantUtils.js';

export interface LevelUpSpellGrantsProps {
	spells: SpellIndexEntry[];
	/** Passed to each card so a spell's cost is the one this character pays. */
	actor: SpellCostActorLike;
	/** The options that pay in place of a granted spell's own cost, by spell uuid. */
	onlyCostOptionsOf?: (uuid: string) => OnlyCostOption[];
	/** The hero as the cost of an only-cost option reads it after this level up. */
	actorAfterLevelUp?: unknown;
	schoolSelections: SchoolSelectionGroup[];
	spellSelections: SpellSelectionGroup[];
	spellIndex: SpellIndex | null;
	selectedSchools: Map<string, string[]>;
	selectedSpells: Map<string, string[]>;
	confirmedSchools: Set<string>;
	spellsToRemove: SpellRemovalEntry[];
	exceptionSelections: SpellSelectionGroup[];
	selectedExceptions: Map<string, string[]>;
	onSchoolsChange: (schools: Map<string, string[]>) => void;
	onSpellsChange: (spells: Map<string, string[]>) => void;
	onExceptionsChange: (spells: Map<string, string[]>) => void;
	onConfirmedChange: (confirmed: Set<string>) => void;
}
