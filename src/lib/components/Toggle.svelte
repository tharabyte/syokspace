<script lang="ts">
	// A setting that is on or off: its name, a quiet line, and the track.
	let {
		label,
		hint,
		on,
		onChange
	}: {
		label: string;
		/** What it does, in a few words. */
		hint?: string;
		on: boolean;
		onChange: (on: boolean) => void;
	} = $props();

	const uid = $props.id();
</script>

<button
	type="button"
	role="switch"
	class={['sk-toggle', on && 'sk-toggle--on']}
	aria-checked={on}
	aria-labelledby={`${uid}-label`}
	aria-describedby={hint ? `${uid}-hint` : undefined}
	onclick={() => onChange(!on)}
>
	<span class="sk-toggle__text">
		<b id={`${uid}-label`}>{label}</b>
		{#if hint}<span class="sk-quiet" id={`${uid}-hint`}>{hint}</span>{/if}
	</span>
	<span class="sk-toggle__track"></span>
</button>
