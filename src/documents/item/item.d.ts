/**
 * Ambient type declarations for Nimble item types to prevent circular dependencies.
 * These provide the type interface without requiring imports from the actual implementation files.
 */

/**
 * Base interface that all Nimble items extend.
 */
declare interface NimbleBaseItem<TypeName extends string = string> extends Item {
	type: TypeName;
	parent: NimbleBaseActor | null;
	identifier: string;
	rules: RulesManagerInterface;
	initialized: boolean;
	tags: Set<string>;
	/** Null when its actor can use it now, else why not. The actor's data preparation sets it. */
	unusable?: string | null;
	document: Item;
	_stats: {
		compendiumSource?: string;
	};
	isType<T extends string>(type: T): this is NimbleBaseItem<T>;
	prepareActorData?(): void;
	prepareChatCardData(options): Promise<unknown>;
}

/**
 * Class item - extends base with class-specific properties.
 */
declare interface NimbleClassItem extends NimbleBaseItem<'class'> {
	type: 'class';
	system: {
		identifier: string;
		classLevel: number;
		hitDieSize: number;
		hpData: number[];
		resources: object[];
		savingThrows: {
			advantage: string;
			disadvantage: string;
		};
		mana: {
			formula: string;
			recovery: string;
		};
		keyAbilityScores: string[];
		groupIdentifiers: string[];
		[key: string]: unknown;
	};
	ASI: Record<string, number>;
	hitDice: { size: number; total: number };
	maxHp: number;
	grantedArmorProficiencies: string[];
	grantedWeaponProficiencies: string[];
}

/**
 * Subclass item - extends base with subclass-specific properties.
 */
declare interface NimbleSubclassItem extends NimbleBaseItem<'subclass'> {
	type: 'subclass';
	identifier: string;
	class: NimbleClassItem | null;
	system: {
		parentClass: string;
		resources: any[];
		[key: string]: any;
	};
}

/**
 * Ancestry item - extends base with ancestry-specific properties.
 */
declare interface NimbleAncestryItem extends NimbleBaseItem<'ancestry'> {
	type: 'ancestry';
	system: {
		description?: string;
		exotic: boolean;
		size?: string[];
		/** Names for the kinds of people this ancestry covers ("Dryad", "Shroomling"). */
		variants?: string[];
		defaultBonus?: string;
		rules?: NimbleBaseRule[];
	};
}

/**
 * Ancestry bonus item - the swappable trait granted alongside an ancestry.
 */
declare interface NimbleAncestryBonusItem extends NimbleBaseItem<'ancestryBonus'> {
	type: 'ancestryBonus';
	system: {
		description?: string;
		rules?: NimbleBaseRule[];
	};
}

/**
 * Background item - extends base with background-specific properties.
 */
declare interface NimbleBackgroundItem extends NimbleBaseItem<'background'> {
	type: 'background';
	system: {
		description?: string;
		rules?: NimbleBaseRule[];
	};
}

/**
 * Object item - extends base with object-specific properties.
 */
declare interface NimbleObjectItem extends NimbleBaseItem<'object'> {
	type: 'object';
	system: {
		objectSizeType: 'slots' | 'stackable' | 'smallSized';
		slotsRequired: number;
		quantity: number;
		equipped: boolean;
		stackSize: number;
		objectType: string;
		identified: boolean;
		unidentifiedName: string;
		description: {
			public: string;
			unidentified: string;
			secret: string;
		};
		properties: {
			reach: number;
			range: number;
			selected: string[];
			strengthRequirement: {
				value: number | null;
				overridesTwoHanded: boolean;
			};
			thrownRange: number;
		};
		[key: string]: unknown;
	};
}
