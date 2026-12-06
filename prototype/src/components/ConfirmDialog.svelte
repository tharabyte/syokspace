<script lang="ts">
  // Asks before something that is hard to undo (delete, report, unlink). Bits UI's
  // AlertDialog handles focus, Escape, outside clicks and screen readers.
  import { AlertDialog } from 'bits-ui';
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { ui } from '../lib/ui.svelte';

  type Confirm = NonNullable<typeof ui.confirm>;
  // keep the last question on screen while the dialog fades out
  let shown = $state<Confirm | null>(null);
  $effect(() => { if (ui.confirm) shown = ui.confirm; });

  function ok() {
    const run = ui.confirm?.run;
    ui.confirm = null;
    run?.();
  }
</script>

<AlertDialog.Root bind:open={() => ui.confirm !== null, (v) => { if (!v) ui.confirm = null; }}>
  <AlertDialog.Portal>
    <AlertDialog.Overlay forceMount>
      {#snippet child({ props, open })}
        {#if open}<div {...props} class="scrim" transition:fade={{ duration: 160 }}></div>{/if}
      {/snippet}
    </AlertDialog.Overlay>
    <AlertDialog.Content forceMount>
      {#snippet child({ props, open })}
        {#if open && shown}
          <div {...props} class="dialog glass" transition:scale={{ start: 0.94, duration: 200, easing: cubicOut }}>
            <AlertDialog.Title level={2}>{#snippet child({ props })}<h2 {...props}>{shown!.title}</h2>{/snippet}</AlertDialog.Title>
            <AlertDialog.Description>{#snippet child({ props })}<p {...props}>{shown!.body}</p>{/snippet}</AlertDialog.Description>
            {#if shown.quote}<blockquote>{shown.quote}</blockquote>{/if}
            <div class="row">
              <AlertDialog.Cancel>{#snippet child({ props })}<button {...props} class="btn btn-ghost">{shown!.cancel ?? 'Cancel'}</button>{/snippet}</AlertDialog.Cancel>
              <AlertDialog.Action onclick={ok}>{#snippet child({ props })}<button {...props} class="btn go" class:danger={shown!.danger}>{shown!.action}</button>{/snippet}</AlertDialog.Action>
            </div>
          </div>
        {/if}
      {/snippet}
    </AlertDialog.Content>
  </AlertDialog.Portal>
</AlertDialog.Root>

<style>
  .scrim { position: fixed; inset: 0; z-index: 60; background: rgba(2, 3, 8, 0.55); backdrop-filter: blur(2px); }
  .dialog {
    position: fixed; z-index: 61; left: 50%; top: 50%; translate: -50% -50%;
    width: min(400px, calc(100vw - 32px)); box-sizing: border-box; padding: 20px 20px 16px; border-radius: 18px;
    background: var(--glass-strong); box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6);
  }
  h2 { margin: 0 0 6px; font-size: 15px; font-weight: 700; }
  p { margin: 0; font-size: 12.5px; line-height: 1.55; color: var(--text-2); }
  blockquote {
    margin: 12px 0 0; padding: 10px 12px; border-radius: 10px;
    background: rgba(255, 255, 255, 0.03); font-size: 12px; line-height: 1.5; color: var(--text-3);
    display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
  }
  .row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .go { background: var(--gold); color: #1a1408; font-weight: 600; }
  .go.danger { background: var(--danger); color: #2a0d0a; }
</style>
