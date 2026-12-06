<script lang="ts">
  // One photo for a station note: pick, see it small, take it off again.
  import { shrinkPhoto } from '../lib/notes.svelte';

  let { photo = $bindable<string | null>(null), onerror }: { photo: string | null; onerror?: (msg: string) => void } = $props();
  let input: HTMLInputElement | undefined = $state();
  let busy = $state(false);

  async function pick() {
    const f = input?.files?.[0];
    if (!f) return;
    busy = true;
    try { photo = await shrinkPhoto(f); }
    catch { onerror?.('That file could not be read as a picture.'); }
    finally { busy = false; if (input) input.value = ''; }
  }
</script>

<input bind:this={input} type="file" accept="image/*" hidden onchange={pick} />
{#if photo}
  <span class="chip">
    <img class="preview" src={photo} alt="Chosen for this note" />
    <button onclick={() => (photo = null)} aria-label="Take the photo off">×</button>
  </span>
{:else}
  <button class="seal-btn" onclick={() => input?.click()} disabled={busy} title="Add one photo to this note">
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 8"/></svg>
    {busy ? 'Shrinking…' : 'Photo'}
  </button>
{/if}

<style>
  .seal-btn { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--text-3); padding: 3px 8px; margin-left: -6px; border-radius: 999px; flex: none; }
  .seal-btn:hover { color: var(--text-2); background: rgba(255,255,255,0.05); }
  .chip { position: relative; display: inline-flex; flex: none; }
  .preview { width: 34px; height: 34px; border-radius: 8px; object-fit: cover; display: block; }
  .chip button { position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; border-radius: 50%; font-size: 12px; line-height: 1; color: var(--text); background: #1a2032; border: 1px solid var(--line-strong); }
</style>
