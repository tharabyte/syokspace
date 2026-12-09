<script lang="ts">
	// sk-credit: what we used, who made it and where from (a plain link), whether
	// we changed it, and its licence (linked to its text when it has one).
	import { messages } from '#lib/i18n/messages.ts';

	let {
		what,
		by,
		licence,
		licenceHref,
		changed = false
	}: {
		/** The work: "Space Fighter". */
		what: string;
		/** Its line, joined by middle dots: words, and a link where it is from. */
		by: (string | { href: string; label: string })[];
		licence: string;
		/** The licence's text. */
		licenceHref?: string;
		/** We changed the work: a quiet line says how. */
		changed?: boolean;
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
	{#if changed}<span class="sk-quiet">{messages.changedForWeb}</span>{/if}
	{#if licenceHref}
		<a
			class="sk-credit__licence"
			href={licenceHref}
			target="_blank"
			rel="external noopener noreferrer"
		>
			{licence}
		</a>
	{:else}
		<span class="sk-credit__licence">{licence}</span>
	{/if}
</div>
