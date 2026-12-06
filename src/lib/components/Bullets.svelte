<script lang="ts">
	// sk-bullets: a short plain list with dots; danger dots for what will be removed.
	let {
		items,
		label,
		danger = false
	}: {
		/** A line, or a line in parts: before, in bold, after. */
		items: readonly (string | readonly [string, string, string])[];
		/** Names the list, when its heading is not tied to it. */
		label?: string;
		danger?: boolean;
	} = $props();
</script>

<ul class={['sk-bullets', danger && 'sk-bullets--danger']} aria-label={label}>
	{#each items as item, i (i)}
		<li>
			{#if typeof item === 'string'}{item}{:else}{item[0]}<b>{item[1]}</b>{item[2]}{/if}
		</li>
	{/each}
</ul>
