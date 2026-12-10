/** Shows the add buttons (StepAddButtons) that follow the header of the clicked button. */
export function showStepAddButtons(event: Event): void {
	const header = (event.currentTarget as HTMLElement | null)?.closest('header');
	const buttons = header?.nextElementSibling as HTMLElement | null | undefined;
	if (buttons) buttons.style.display = 'block';
}
