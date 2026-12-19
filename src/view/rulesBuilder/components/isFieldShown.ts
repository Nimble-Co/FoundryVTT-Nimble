/** What a field's `showWhen` can read besides the rule data. */
export interface FieldContext {
	/** The type of the item that holds the rule. Absent when the rule is not on an item. */
	itemType?: string;
}

interface FieldExtras {
	widget?: string | ((data: Record<string, unknown>) => string);
	showWhen?: (data: Record<string, unknown>, context: FieldContext) => boolean;
}

/** The context of the rules on this document. */
export function fieldContextOf(
	document: { documentName?: string | null; type?: string } | null | undefined,
): FieldContext {
	return document?.documentName === 'Item' && document.type ? { itemType: document.type } : {};
}

/** Whether a rule field shows for the current data: its `showWhen`, and not the `hidden` widget. */
export function isFieldShown(
	field: foundry.data.fields.DataField.Any,
	data: Record<string, unknown>,
	context: FieldContext = {},
): boolean {
	const options = (field as unknown as { options?: FieldExtras }).options;
	const widget = typeof options?.widget === 'function' ? options.widget(data) : options?.widget;
	if (widget === 'hidden') return false;
	return typeof options?.showWhen === 'function' ? Boolean(options.showWhen(data, context)) : true;
}
