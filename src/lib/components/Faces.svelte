<script lang="ts">
	// A few people of a place by their marks, overlapping. Never a count: the
	// group is named in words, and only the first few show.
	import Avatar from '#lib/components/Avatar.svelte';

	/** Faces shown at most. */
	const FACES_MAX = 5;

	let {
		label,
		people
	}: {
		/** Said aloud for the group: "People in Rooftop watchers". */
		label: string;
		people: { name: string; hue: number }[];
	} = $props();
</script>

<span class="sk-faces" role="img" aria-label={label}>
	{#each people.slice(0, FACES_MAX) as person, i (i)}
		<Avatar name={person.name} hue={person.hue} size="sm" />
	{/each}
</span>
