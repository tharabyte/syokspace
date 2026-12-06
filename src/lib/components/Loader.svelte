<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		steps = messages.loaderSteps,
		step,
		progress,
		failed = false,
		onRetry
	}: {
		/** Labels in order; defaults to the seven loading steps. */
		steps?: readonly string[];
		/** Index of the step running now; earlier ones are done. */
		step: number;
		/** 0..1 for the one bar. Never shown as a number. */
		progress: number;
		failed?: boolean;
		onRetry: () => void;
	} = $props();

	const fill = $derived(Math.min(1, Math.max(0, progress)) * 100);
</script>

<div class="sk-loader" role="status" aria-live="polite" aria-busy={!failed}>
	<div class="sk-loader__orbit" aria-hidden="true">
		<span class="sk-loader__sun"></span><span class="sk-loader__ring"></span><span
			class="sk-loader__ring"
		></span><span class="sk-loader__ring"></span>
	</div>
	<div class="sk-loader__brand"><Icon name="spark" size={20} />{messages.brand}</div>
	{#if failed}
		<p class="sk-muted line">{messages.loaderFailed}</p>
		<Button variant="ghost" onclick={onRetry}>{messages.tryAgain}</Button>
	{:else}
		<div class="sk-loader__bar" aria-hidden="true">
			<span class="sk-loader__fill" style:width={`${fill}%`}></span>
		</div>
		<ol class="sk-loader__steps">
			{#each steps as label, i (i)}
				<li
					class={[
						'sk-loader__step',
						i < step && 'sk-loader__step--done',
						i === step && 'sk-loader__step--now'
					]}
					aria-current={i === step ? 'step' : undefined}
				>
					<span class="sk-loader__tick">
						{#if i < step}<Icon name="check" size={9} />{/if}
					</span>{label}
				</li>
			{/each}
		</ol>
	{/if}
</div>

<style>
	.line {
		margin: 0;
	}
</style>
