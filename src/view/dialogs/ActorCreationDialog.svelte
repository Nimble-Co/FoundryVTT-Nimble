<script>
	import localize from '../../utils/localize.js';
	import { PARTY_INVENTORY_TYPE } from '../../utils/partyInventory/partyInventoryType.js';

	let { dialog } = $props();
	const { Actor, actorImport, actorTypeBanners } = CONFIG.NIMBLE;
	const { documentClasses } = Actor;

	delete documentClasses.base;
</script>

<article>
	<ul class="nimble-actor-type-list">
		{#each Object.keys(documentClasses).filter((actorType) => actorType !== PARTY_INVENTORY_TYPE) as actorType}
			{@const actorTypeName = localize(`TYPES.Actor.${actorType}`)}

			<li class="nimble-actor-type-list__option nimble-card">
				<button
					class="nimble-card__button"
					onclick={() => dialog.submitActorType.call(dialog, actorType)}
				>
					<img class="nimble-card__img" src={actorTypeBanners[actorType]} alt={actorTypeName} />

					<h3 class="nimble-card__title nimble-heading" data-heading-variant="section">
						{actorTypeName}
					</h3>
				</button>
			</li>
		{/each}
	</ul>

	<div class="nimble-import-section">
		<button
			class="nimble-button"
			data-button-variant="full-width"
			onclick={() => dialog.importActorFromJson.call(dialog)}
		>
			<i class="fa-solid fa-file-import"></i>
			{game.i18n.localize(actorImport.jsonButtonLabel)}
		</button>

		{#if game.user.isGM}
			<button
				class="nimble-button"
				data-button-variant="full-width"
				onclick={() => dialog.openNimbleNexusImport.call(dialog)}
			>
				<i class="fa-solid fa-file-import"></i>
				{game.i18n.localize(actorImport.buttonLabel)}
			</button>
		{/if}
	</div>
</article>

<style lang="scss">
	article {
		padding: 1rem;
		height: 100%;
	}

	.nimble-actor-type-list {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-auto-rows: minmax(0, 1fr);
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
		height: 100%;

		&__option {
			height: 100%;
			min-height: 0;
			padding: 0;

			button {
				width: 100%;
				height: 100%;
				padding: 0;
			}
		}
	}

	.nimble-actor-type-list {
		--nimble-card-content-grid: 'img' 'title';
		--nimble-card-column-dimensions: 1fr;
		--nimble-card-row-dimensions: 1fr auto;
		--nimble-card-width: 100%;
		--nimble-card-image-height: 100%;
		--nimble-card-image-width: 100%;
		--nimble-card-image-bl-border-radius: 0;
		--nimble-card-image-tr-border-radius: 4px;
		--nimble-card-image-tl-border-radius: 4px;

		--nimble-document-list-columns: repeat(3, 1fr);
		--nimble-document-list-gap: 0.375rem;

		--nimble-heading-justification: center;
		--nimble-heading-padding: 0.5rem;
		--nimble-heading-size: var(--nimble-md-text);
	}
	.nimble-card__button {
		display: flex;
		flex-direction: column;

		.nimble-card__img {
			flex: 1;
			min-height: 0;
			object-fit: cover;
			max-height: calc(100% - 16px);
		}
	}

	.nimble-import-section {
		display: flex;
		flex-direction: row;
		gap: 0.5rem;
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px solid var(--color-border-light-tertiary);

		button {
			flex: 1 1 0;
			min-width: 0;
		}
	}
</style>
