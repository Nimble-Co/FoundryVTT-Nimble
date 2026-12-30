export interface ConfirmBarProps {
	question: string;
	/** Sits flush against the bottom of its container. */
	footer?: boolean;
	/** default "Delete" */
	confirmLabel?: string;
	/** default "Keep" */
	cancelLabel?: string;
	onconfirm?: () => void;
	oncancel?: () => void;
}
