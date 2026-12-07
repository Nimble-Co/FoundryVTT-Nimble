import localize from '#utils/localize.js';

const TEXT = 'NIMBLE.transformation.presets';

/** The name that the GM gives a new preset, or null when the GM closes the window. */
export async function askPresetName(): Promise<string | null> {
	const answer = (await foundry.applications.api.DialogV2.input({
		window: { title: localize(`${TEXT}.saveTitle`) },
		content: `<div class="form-group"><label for="nimble-preset-name">${localize(`${TEXT}.nameLabel`)}</label><input id="nimble-preset-name" type="text" name="name" required autofocus></div>`,
		ok: { label: localize(`${TEXT}.save`), icon: 'fa-solid fa-floppy-disk' },
		rejectClose: false,
	} as never)) as { name?: unknown } | null;
	const name = String(answer?.name ?? '').trim();
	return name || null;
}
