<script lang="ts">
  // Building a station beside a star: its name, who can see it, its look and the colour of its lights.
  import { Dialog } from 'bits-ui';
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { selectBody, toast, nameOf, focusDialog } from '../lib/ui.svelte';
  import { sparkle } from '../lib/audio.svelte';
  import { foundStation, stationNameError, STATION_MODELS, ALL_STATION_MODELS, STATION_HUES, type StationModel } from '../lib/stations.svelte';

  let { open = $bindable(false), host }: { open: boolean; host: string } = $props();

  let name = $state('');
  let visibility = $state<'public' | 'private'>('public');
  let model = $state<StationModel>('gangut');
  let hue = $state(STATION_HUES[0]);
  let error = $state('');
  $effect.pre(() => { if (open) { name = ''; visibility = 'public'; model = 'gangut'; hue = STATION_HUES[0]; error = ''; } });

  function build() {
    const e = stationNameError(name);
    if (e) { error = e; return; }
    const s = foundStation(host, name, visibility, { model, hue });
    sparkle();
    open = false;
    selectBody(s.key);
    toast(`${s.name} is built near ${nameOf(host)}. Invite people from Members.`);
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Portal>
    <Dialog.Overlay forceMount>
      {#snippet child({ props, open })}
        {#if open}<div {...props} class="scrim" transition:fade={{ duration: 180 }}></div>{/if}
      {/snippet}
    </Dialog.Overlay>
    <Dialog.Content forceMount aria-label="Build a station" onOpenAutoFocus={focusDialog('.found-pop input')}>
      {#snippet child({ props, open })}
        {#if open}
          <div {...props} class="found-pop" transition:scale={{ start: 0.96, duration: 200, easing: cubicOut }}>
            <header>
              <div class="ttl">
                <p class="eyebrow">Near {nameOf(host)}</p>
                <Dialog.Title class="found-title">Build a station</Dialog.Title>
              </div>
              <Dialog.Close>
                {#snippet child({ props })}
                  <button {...props} class="icon-btn" aria-label="Close">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                  </button>
                {/snippet}
              </Dialog.Close>
            </header>
            <div class="body">
              <label class="lbl" for="st-name">Name</label>
              <input id="st-name" bind:value={name} maxlength="60" placeholder="Night Shift, Class of 2014, The Tan Family…" autocomplete="off"
                onkeydown={(e) => { if (e.key === 'Enter') build(); }} oninput={() => (error = '')} />

              <p class="lbl">Who can see it</p>
              <div class="vises">
                <button class="vis" class:on={visibility === 'public'} onclick={() => (visibility = 'public')} aria-pressed={visibility === 'public'}>
                  <strong>Public</strong><span>Anyone can find it and read its board. Only members write.</span>
                </button>
                <button class="vis" class:on={visibility === 'private'} onclick={() => (visibility = 'private')} aria-pressed={visibility === 'private'}>
                  <strong>Private</strong><span>Only members know it is there.</span>
                </button>
              </div>

              <p class="lbl">Look</p>
              <div class="models">
                {#each ALL_STATION_MODELS as m (m)}
                  <button class="model" class:on={model === m} onclick={() => (model = m)} aria-pressed={model === m} title={STATION_MODELS[m].credit}>
                    <img src="{import.meta.env.BASE_URL}models/stations/{STATION_MODELS[m].file}.webp" alt="" width="80" height="80" />
                    <span>{STATION_MODELS[m].name}</span>
                  </button>
                {/each}
              </div>

              <p class="lbl">Light colour</p>
              <div class="hues">
                {#each STATION_HUES as h (h)}
                  <button class="hue" class:on={hue === h} style="--c: hsl({h} 75% 66%)" onclick={() => (hue = h)} aria-pressed={hue === h} aria-label="Colour {h}"></button>
                {/each}
              </div>

              {#if error}<p class="error">{error}</p>{/if}
              <button class="btn btn-primary go" onclick={build} disabled={!name.trim()}>Build station</button>
              <p class="note">You are its founder. Nobody joins without an invite.</p>
            </div>
          </div>
        {/if}
      {/snippet}
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
  .scrim { position: fixed; inset: 0; z-index: 30; background: rgba(3, 5, 12, 0.5); backdrop-filter: blur(2px); }
  .found-pop {
    position: fixed; z-index: 31; left: 50%; top: 50%; translate: -50% -50%;
    width: min(480px, calc(100vw - 28px)); max-height: min(760px, calc(100dvh - 40px));
    display: flex; flex-direction: column; border-radius: 20px; background: var(--glass-strong);
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6); outline: none; overflow: hidden;
  }
  header { display: flex; align-items: flex-start; gap: 14px; padding: 20px 14px 14px 22px; border-bottom: 1px solid var(--line); }
  .ttl { flex: 1; min-width: 0; }
  .eyebrow { margin: 0; font-size: 11.5px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--text-3); font-weight: 500; }
  :global(.found-title) { margin: 2px 0 0; font-family: var(--serif); font-weight: 700; font-size: 24px; line-height: 1.1; letter-spacing: -0.04em; color: #f7f4ec; }
  .body { overflow-y: auto; padding: 6px 22px 20px; display: grid; overscroll-behavior: contain; }
  .lbl { margin: 16px 0 8px; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
  input { font: 14px var(--sans); padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line-strong); background: rgba(255, 255, 255, 0.04); color: var(--text); outline: none; }
  input:focus { border-color: rgba(243, 201, 122, 0.5); }
  .vises { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .vis { display: grid; gap: 4px; text-align: left; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line-strong); }
  .vis strong { font-size: 13px; }
  .vis span { font-size: 11.5px; line-height: 1.45; color: var(--text-3); }
  .vis.on { border-color: rgba(243, 201, 122, 0.55); background: rgba(243, 201, 122, 0.08); }
  .models { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
  .model { display: grid; justify-items: center; gap: 2px; padding: 6px 2px 8px; border-radius: 12px; border: 1px solid var(--line); font-size: 11.5px; color: var(--text-2); }
  .model img { width: 100%; max-width: 80px; height: auto; aspect-ratio: 1; }
  .model:hover { background: rgba(255, 255, 255, 0.04); }
  .model.on { border-color: rgba(243, 201, 122, 0.55); background: rgba(243, 201, 122, 0.08); color: var(--text); }
  .hues { display: flex; gap: 10px; }
  .hue { width: 26px; height: 26px; border-radius: 50%; background: var(--c); box-shadow: 0 0 10px color-mix(in srgb, var(--c) 50%, transparent); outline: 2px solid transparent; outline-offset: 3px; }
  .hue.on { outline-color: var(--c); }
  .error { margin: 14px 0 0; color: var(--danger); font-size: 12.5px; }
  .go { margin-top: 20px; height: 42px; }
  .note { margin: 10px 0 0; text-align: center; font-size: 12px; color: var(--text-3); }
  @media (max-width: 560px) {
    .found-pop { top: auto; bottom: 0; translate: -50% 0; width: 100vw; max-height: 90dvh; border-radius: 20px 20px 0 0; }
  }
</style>
