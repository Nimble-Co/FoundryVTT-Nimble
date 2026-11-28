<!--
@component
The portrait at the top of the rail, or in the tile of the narrow header, of both sheets. The frame has a fixed size and
always shows the whole image; a blurred copy of the same image fills the sides it leaves empty. The image settings move
and scale it, so a user can zoom it to fill the frame. In edit mode it has the change-portrait button. It shows the
fallback portrait when the image does not load. A core icon (no art yet) is a quiet placeholder.
-->
<script lang="ts">
	import type { SheetPortraitProps } from '#types/components/actorSheets/SheetPortrait.d.ts';
	import { PORTRAIT_FALLBACK_IMAGE } from '#view/ui/ctTopTracker/constants.js';

	let { view, form, onChangePortrait }: SheetPortraitProps = $props();

	let failedFor: string | null = $state(null);
	const src = $derived(failedFor === view.img ? PORTRAIT_FALLBACK_IMAGE : view.img);
	const placeholder = $derived(src.startsWith('icons/svg/'));
</script>

<div class="clip">
	{#if !placeholder}
		<div class="blur-fill" style:background-image="url({JSON.stringify(src)})"></div>
	{/if}
	<img
		class={form}
		class:placeholder
		{src}
		alt={view.name}
		draggable="false"
		style:translate="{view.portrait.x}px {view.portrait.y}px"
		style:scale={view.portrait.scale / 100}
		onerror={() => (failedFor = view.img)}
	/>
</div>
{#if onChangePortrait}
	<button
		type="button"
		class="nimble-u-reset-button change"
		class:bottom-left={form === 'header'}
		aria-label={view.text.changePortrait}
		data-tooltip={view.text.changePortrait}
		onclick={(event) => onChangePortrait(event.shiftKey)}
	>
		<i class="fa-solid fa-image"></i>
	</button>
{/if}

<style>
	.clip {
		position: absolute;
		inset: 0;
		overflow: hidden;
	}
	.blur-fill {
		position: absolute;
		inset: -24px;
		background-position: center;
		background-size: cover;
		filter: blur(14px) brightness(0.42) saturate(1.15);
	}
	img {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		border: 0;
		object-fit: contain;
		transform-origin: top center;
	}
	.rail {
		object-position: center top;
	}
	.header {
		object-position: center;
	}
	.change {
		position: absolute;
		top: 7px;
		left: 8px;
		z-index: 1;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 4px;
		background: var(--nimble-ui-scrim);
		font-size: 0.75rem;
		color: var(--nimble-ui-fill-ink);
	}
	.change:hover {
		background: var(--nimble-ui-scrim-strong);
	}
	.bottom-left {
		top: auto;
		bottom: 5px;
		left: 5px;
	}
	.placeholder {
		top: 12%;
		height: 76%;
		object-position: center;
		opacity: 0.12;
	}
</style>
