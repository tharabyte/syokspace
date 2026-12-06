<script lang="ts">
	// sk-credit: what we used, who made it and where from (a plain link), and its licence.
	let {
		what,
		by,
		licence
	}: {
		/** The work: "Space Fighter". */
		what: string;
		/** Its line, joined by middle dots: words, and a link where it is from. */
		by: (string | { href: string; label: string })[];
		licence: string;
	} = $props();
	const dot = ' · ';
</script>

<div class="sk-credit">
	<span class="sk-credit__what">{what}</span>
	<span class="sk-credit__by">
		{#each by as part, i (i)}{#if i > 0}{dot}{/if}{#if typeof part === 'string'}{part}{:else}<a
					href={part.href}
					target="_blank"
					rel="external noopener noreferrer"
				>
					{part.label}
				</a>{/if}{/each}
	</span>
	<span class="sk-credit__licence">{licence}</span>
</div>
