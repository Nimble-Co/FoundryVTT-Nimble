<!--
@component
The Show button of the Actions tab: it names the group that shows, and opens a menu of the groups.
A long name (the form's) is cut on the button and whole in the menu.
A choice, Escape, Shift+Tab, a pointer down outside, or moving the focus away closes the menu.
-->
<script lang="ts">
	import type { HeroGroupMenuProps } from '#types/components/actorSheets/HeroGroupMenu.d.ts';
	import { moveGridFocus } from '../../shared/gridKeys.ts';

	let { options, value, label, show, onchange }: HeroGroupMenuProps = $props();

	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();
	let button: HTMLButtonElement | undefined = $state();
	let menu: HTMLDivElement | undefined = $state();

	$effect(() => {
		// On opening, and again when the focused option goes, for example Spells when combat ends.
		void options;
		if (!menu || menu.contains(menu.ownerDocument.activeElement)) return;
		menu.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
	});

	$effect(() => {
		// A detached sheet is in the document of its own window.
		const sheetDocument = menu?.ownerDocument;
		const onpointerdown = (event: PointerEvent) => closeFrom(event.target);
		sheetDocument?.addEventListener('pointerdown', onpointerdown, true);
		return () => sheetDocument?.removeEventListener('pointerdown', onpointerdown, true);
	});

	function closeFrom(target: EventTarget | null) {
		if (target && !root?.contains(target as Node)) open = false;
	}

	function closeToButton() {
		button?.focus();
		open = false;
	}

	function choose(next: string) {
		closeToButton();
		if (next !== value) onchange(next);
	}

	function onkeydown(event: KeyboardEvent) {
		if (!open) return;
		const back = event.key === 'Escape' || (event.key === 'Tab' && event.shiftKey);
		if (!back) return moveGridFocus(menu, event);
		event.preventDefault();
		closeToButton();
	}
</script>

<div
	class="show"
	role="presentation"
	bind:this={root}
	{onkeydown}
	onfocusout={(event) => closeFrom(event.relatedTarget)}
>
	<button
		type="button"
		class="nimble-u-reset-button button"
		aria-haspopup="menu"
		aria-expanded={open}
		bind:this={button}
		onclick={() => (open = !open)}
	>
		<i class="fa-solid fa-filter"></i>
		<span class="word">{show}</span>
		<span class="name">{options.find((option) => option.value === value)?.label}</span>
		<i class="fa-solid fa-chevron-down"></i>
	</button>
	{#if open}
		<div class="menu" role="menu" aria-label={label} bind:this={menu}>
			{#each options as option (option.value)}
				<button
					type="button"
					class="nimble-u-reset-button"
					role="menuitemradio"
					aria-checked={option.value === value}
					tabindex="-1"
					onclick={() => choose(option.value)}
				>
					<i class="fa-solid fa-check"></i>{option.label}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.show {
		position: relative;
		min-width: 0;
	}
	.button {
		display: flex;
		align-items: center;
		gap: 6px;
		max-width: 100%;
		height: 28px;
		padding: 0 10px;
		border: 1px solid var(--nimble-ui-ring);
		border-radius: 4px;
		font: 700 0.75rem/1.2 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
		white-space: nowrap;
	}
	.button:hover,
	.button:focus-visible,
	.button[aria-expanded='true'] {
		border-color: var(--nimble-ui-highlight);
		background: var(--nimble-ui-hover);
		outline: none;
	}
	.button i {
		font-size: 0.688rem;
	}
	.word {
		font-weight: 600;
		color: var(--nimble-ui-ink-muted);
	}
	.name {
		max-width: 11rem;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.menu {
		position: absolute;
		top: 100%;
		left: 0;
		z-index: 4;
		min-width: 11rem;
		margin-top: 4px;
		padding: 4px;
		border: 1px solid var(--nimble-ui-line);
		border-radius: 4px;
		background: var(--nimble-ui-raised);
		box-shadow: 0 8px 24px rgb(0 0 0 / 28%);
	}
	.menu button {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 6px 8px;
		border-radius: 3px;
		font: 600 0.75rem/1.2 var(--nimble-primary-font);
		color: var(--nimble-ui-ink);
		text-align: left;
		overflow-wrap: anywhere;
	}
	.menu button:hover,
	.menu button:focus-visible {
		background: var(--nimble-ui-hover);
		outline: none;
	}
	.menu i {
		font-size: 0.688rem;
		visibility: hidden;
	}
	.menu button[aria-checked='true'] {
		color: var(--nimble-ui-highlight);
	}
	.menu button[aria-checked='true'] i {
		visibility: visible;
	}
</style>
