<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let {
		label,
		value = $bindable('')
	}: {
		/** Said aloud and shown as the placeholder: "Search your notes". */
		label: string;
		value?: string;
	} = $props();
</script>

<label class="sk-search__box">
	<Icon name="search" size={16} />
	<input
		type="text"
		role="searchbox"
		enterkeyhint="search"
		autocomplete="off"
		placeholder={label}
		aria-label={label}
		bind:value
	/>
</label>
