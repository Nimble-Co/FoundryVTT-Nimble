<script>
	import DamageRoll from './DamageRoll.svelte';
	import UserDamageLine from './UserDamageLine.svelte';

	let { node } = $props();
	let damageType = $derived(node.damageType);
	let ignoreArmor = $derived(node.ignoreArmor);
	let outcome = $derived(node.outcome);
	let roll = $derived(node.roll);
</script>

<DamageRoll
	{damageType}
	{ignoreArmor}
	{outcome}
	{roll}
	nodeId={node.parentNode}
	damageMultiplier={node.damageMultiplier ?? 1}
	source={node.source ?? null}
	forTarget={node.forTarget ?? null}
/>

{#if node.recipient === 'self'}
	<UserDamageLine {node} />
{/if}
