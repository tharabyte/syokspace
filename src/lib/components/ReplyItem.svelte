<script lang="ts">
	// One reply in a thread: a tinted block, never a line down one side.
	import Avatar from '#lib/components/Avatar.svelte';

	let {
		who,
		hue,
		mine = false,
		when,
		text
	}: {
		/** The writer's name, or "You". */
		who: string;
		hue: number;
		mine?: boolean;
		/** "1h", "just now". */
		when: string;
		text: string;
	} = $props();
</script>

<div class="sk-reply">
	<div class="sk-reply__head">
		<Avatar name={who} {hue} size="sm" me={mine} />
		<b>{who}</b>
		<span class="sk-quiet">{when}</span>
	</div>
	<p class="sk-reply__text">{text}</p>
</div>
