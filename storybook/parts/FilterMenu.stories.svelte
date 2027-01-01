<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import { fn } from 'storybook/test';
	import FilterMenu from '#view/actorSheets/shared/FilterMenu.svelte';

	const groups = [
		{ value: 'all', label: 'All' },
		{ value: 'weapons', label: 'Weapons' },
		{ value: 'features', label: 'Features' },
		{ value: 'reactions', label: 'Reactions' },
	];

	const { Story } = defineMeta({
		title: 'Parts/Rows/FilterMenu',
		component: FilterMenu,
		args: { options: groups, label: 'Groups of actions', prefix: 'Show', onchange: fn() },
	});
</script>

<Story name="All groups" args={{ value: 'all', filtered: false }} />
<Story name="One group" args={{ value: 'reactions', filtered: true }} />
