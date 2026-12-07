/**
 * Prop types for the rules-builder UI feature. Co-located with the components
 * to keep the feature self-contained — see `AGENTS.md` Code Promotion Rules.
 *
 * Widgets read a current value and emit changes through `onChange`. The
 * `<SchemaFieldRenderer>` is responsible for translating between the rule's
 * schema shape and these props — widgets stay generic and don't know about
 * rules.
 */

import type { NimbleActiveEffect } from '#documents/activeEffect/activeEffect.js';
import type { NimbleBaseItem } from '#documents/item/base.svelte.js';
import type { Predicate, RawPredicate } from '../../etc/Predicate.js';

/** A document that holds rules in `system.rules`: an item or an Active Effect. */
export type RuleHolder = NimbleBaseItem | NimbleActiveEffect;

export interface RuleSource {
	id: string;
	type: string;
	label?: string;
	disabled?: boolean;
	[key: string]: unknown;
}

export interface RulesBuilderWindowProps {
	document: RuleHolder;
}

export interface SchemaFieldRendererProps {
	/** The Foundry schema field — output of `defineSchema()` for a rule. */
	field: foundry.data.fields.DataField.Any;
	/** Current value at this field. */
	value: unknown;
	/** Full rule data — used to evaluate `field.showWhen` against siblings. */
	parentData: Record<string, unknown>;
	/** The whole rule, for a field inside a list row or group. Defaults to `parentData`. */
	ruleData?: Record<string, unknown>;
	/** Emit a new value for this field. The parent merges it into the rule. */
	onChange: (next: unknown) => void;
	/** Field name (for label fallback and the inline-error block). */
	name: string;
	/** Disabled state (read-only mode). */
	disabled?: boolean;
	/** Rule holder — passed through to widgets that need a document context
	 *  (e.g. RichTextEditor for enrichHTML / documentUUID wiring). */
	document?: RuleHolder;
	/** The name a screen reader reads for an input that shows no label of its own. */
	ariaLabel?: string;
}

export interface FormulaInputProps {
	value: string;
	onChange: (next: string) => void;
	placeholder?: string;
	disabled?: boolean;
	dice?: boolean;
}

export interface RichTextEditorProps {
	value: string;
	onChange: (next: string) => void;
	disabled?: boolean;
	placeholder?: string;
	/** Optional parent document — used to drive enrichHTML's rollData / secrets
	 *  context and the underlying form-control's documentUUID binding. */
	document?: RuleHolder;
}

export interface PredicateBuilderProps {
	value: RawPredicate;
	onChange: (next: RawPredicate) => void;
	/** The text above the rows. The default is about a rule. */
	intro?: string;
	/**
	 * Optional domain to render the "currently matches" preview against. When
	 * omitted, the preview is suppressed (the builder is in a context with no
	 * parent actor — e.g. unowned compendium item).
	 */
	previewDomain?: Set<string>;
	/**
	 * Whether the owning rule applies during prePrepareData. Late domain tags
	 * (CONFIG.NIMBLE.LATE_PREDICATE_KEYS) never match in that phase, so the
	 * builder warns instead of showing a false preview.
	 */
	appliesInPrePrepareData?: boolean;
}

export interface RuleCardProps {
	/** The reactive rule source object — typed loosely so the card stays generic. */
	rule: Record<string, unknown>;
	/** RulesManager instance bound to the rule holder. */
	manager: {
		updateRule: (id: string, data: Record<string, unknown>) => Promise<unknown>;
		failureFor?: (id: string) => string | undefined;
	};
	/** Parent actor's tag domain, used to surface typeahead suggestions and a live
	 *  match preview in `<PredicateBuilder>`. Undefined for unowned items. */
	previewDomain?: Set<string>;
	onDelete?: () => void;
	/** Hide the body + advanced section, keeping just the header visible. */
	collapsed?: boolean;
	onToggleCollapse?: () => void;
	/** Added in this window. Only a new pool takes its identifier from its first label. */
	isNew?: boolean;
	/** Rule holder — threaded through to rich-text widgets. */
	document?: RuleHolder;
}

export interface ResolvedFormField {
	name: string;
	field: foundry.data.fields.DataField.Any;
	isBoolean: boolean;
	/** False when the group heading already is this field's label. */
	showLabel: boolean;
}

export interface ResolvedFormGroup {
	key: string;
	/** Lang key of the group question, when the layout gives one. */
	label?: string;
	/** Field whose label is the group question, when the layout gives none. */
	labelField?: ResolvedFormField;
	hint?: string;
	fields: ResolvedFormField[];
}

export interface RuleFormLayoutProps {
	groups: ResolvedFormGroup[];
	rule: Record<string, unknown>;
	onFieldChange: (name: string, value: unknown) => void;
	fieldLabel: (name: string, field: foundry.data.fields.DataField.Any) => string;
	fieldHint: (field: foundry.data.fields.DataField.Any) => string;
	previewDomain?: Set<string>;
	appliesInPrePrepareData?: boolean;
	document?: RuleHolder;
}

export interface RuleTypePickerProps {
	onPick: (ruleKey: string) => void;
	/** Hide the rule types that work only on an item. */
	forEffect?: boolean;
	disabled?: boolean;
}

export type { WidgetHint } from '../../models/rules/_widgetOption.js';

export type { Predicate, RawPredicate };
