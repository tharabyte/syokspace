<script lang="ts">
	import Loader from '#lib/components/Loader.svelte';

	let {
		steps,
		step,
		progress,
		failed = false,
		onRetry
	}: {
		/** Step labels; defaults to messages.loaderSteps. */
		steps?: readonly string[];
		step: number;
		progress: number;
		failed?: boolean;
		onRetry: () => void;
	} = $props();
</script>

<!-- the loader covers the sky: it is what the loader is waiting for -->
<div class="sk-app screen">
	<Loader {steps} {step} {progress} {failed} {onRetry} />
</div>

<style>
	.screen {
		height: 100%;
	}
</style>
