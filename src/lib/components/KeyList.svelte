<script lang="ts">
	// sk-keys: what each key, button or gesture does on one device. Keys are
	// caps (sk-kbd--cap); gestures are words (sk-keys__gesture); a joining word
	// ("or", "+") sits between them.
	import type { KeyPart } from '#lib/components/types.ts';

	let {
		rows
	}: {
		rows: { what: string; how: KeyPart[] }[];
	} = $props();
</script>

<dl class="sk-keys">
	{#each rows as row (row.what)}
		<div class="sk-keys__row">
			<dt class="sk-keys__what">{row.what}</dt>
			<dd class="sk-keys__how">
				{#each row.how as part, i (i)}
					{#if 'key' in part}<kbd class="sk-kbd sk-kbd--cap">
							{part.key}
						</kbd>{:else if 'gesture' in part}<span class="sk-keys__gesture">
							{part.gesture}
						</span>{:else}<span>{part.word}</span>{/if}
				{/each}
			</dd>
		</div>
	{/each}
</dl>
