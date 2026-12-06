<script lang="ts">
  // Stays up until everything is ready: data, notes, the universe, the sky photo, your ship
  // and the first frames. Each step is listed and ticked off as it finishes.
  import { fade } from 'svelte/transition';

  let { steps, step, progress, done, error, notes = 0 }: { steps: string[]; step: number; progress: number; done: boolean; error: string; notes?: number } = $props();

  const label = (i: number) => (i === 2 && notes ? `Placing ${notes.toLocaleString()} notes` : steps[i]);
</script>

{#if !done || error}
  <div class="loader" out:fade={{ duration: 700 }} role="status" aria-live="polite" aria-busy={!done}>
    <div class="orbit" aria-hidden="true">
      <span class="sun"></span>
      <span class="ring r1"><i></i></span>
      <span class="ring r2"><i></i></span>
      <span class="ring r3"><i></i></span>
    </div>

    <div class="mark">
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" fill="var(--gold)"/></svg>
      syokspace
    </div>

    {#if error}
      <p class="err">The sky did not load. {error}</p>
      <button class="btn btn-ghost" onclick={() => location.reload()}>Try again</button>
    {:else}
      <div class="bar" aria-hidden="true"><span style="transform: scaleX({Math.max(0.02, progress)})"></span></div>
      <p class="now">{label(step)}<span class="dots"></span> <em>{Math.round(progress * 100)}%</em></p>

      <ol class="steps">
        {#each steps as _, i}
          <li class:done={i < step || (done && i === step)} class:current={i === step && !done}>
            <span class="tick" aria-hidden="true">
              {#if i < step}<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2"><path d="M5 12.5 10 17 19 7"/></svg>{/if}
            </span>
            {label(i)}
          </li>
        {/each}
      </ol>
    {/if}
  </div>
{/if}

<style>
  .loader {
    position: fixed; inset: 0; z-index: 100; display: grid; place-content: center; justify-items: center; gap: 16px; padding: 24px;
    background: radial-gradient(ellipse at 50% 45%, #0b1230 0%, #02030a 68%);
  }
  .orbit { position: relative; width: 96px; height: 96px; margin-bottom: 6px; }
  .sun {
    position: absolute; inset: 50%; width: 10px; height: 10px; margin: -5px; border-radius: 50%;
    background: #fff3d6; box-shadow: 0 0 14px 4px rgba(243, 201, 122, 0.55), 0 0 40px 10px rgba(243, 201, 122, 0.15);
  }
  .ring { position: absolute; inset: 50%; border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 50%; animation: spin linear infinite; }
  .ring i { position: absolute; top: -2.5px; left: 50%; width: 5px; height: 5px; margin-left: -2.5px; border-radius: 50%; }
  .r1 { width: 40px; height: 40px; margin: -20px; animation-duration: 3.2s; }
  .r1 i { background: #8fa3ff; box-shadow: 0 0 6px #8fa3ff; }
  .r2 { width: 66px; height: 66px; margin: -33px; animation-duration: 5.5s; animation-direction: reverse; }
  .r2 i { background: #6fcdee; box-shadow: 0 0 6px #6fcdee; }
  .r3 { width: 94px; height: 94px; margin: -47px; animation-duration: 9s; }
  .r3 i { background: var(--gold); box-shadow: 0 0 6px var(--gold); }
  @keyframes spin { to { transform: rotate(360deg); } }

  .mark { display: flex; align-items: center; gap: 8px; font-family: var(--serif); font-weight: 700; font-size: 28px; letter-spacing: -0.05em; color: #f4f1ea; }
  .bar { width: 260px; height: 2px; background: rgba(255, 255, 255, 0.08); border-radius: 2px; overflow: hidden; margin-top: 6px; }
  .bar span { display: block; height: 100%; background: linear-gradient(90deg, #8fa3ff, var(--gold)); transform-origin: left; transition: transform 0.35s ease-out; }
  .now { margin: 0; color: var(--text-2); font-size: 12.5px; font-variant-numeric: tabular-nums; min-height: 18px; }
  .now em { font-style: normal; color: var(--text-3); margin-left: 6px; }
  .dots::after { content: ''; animation: dots 1.2s steps(4) infinite; }
  @keyframes dots { 0% { content: ''; } 25% { content: '.'; } 50% { content: '..'; } 75% { content: '...'; } }

  .steps { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 7px; width: 260px; }
  .steps li { display: flex; align-items: center; gap: 10px; font-size: 11.5px; color: var(--text-3); opacity: 0.55; transition: opacity 0.3s, color 0.3s; }
  .steps li.current { opacity: 1; color: var(--text); }
  .steps li.done { opacity: 0.85; color: var(--text-2); }
  .tick { width: 14px; height: 14px; flex: none; border-radius: 50%; border: 1px solid var(--line-strong); display: grid; place-items: center; color: #1a1408; }
  .steps li.done .tick { background: var(--gold); border-color: var(--gold); }
  .steps li.current .tick { border-color: transparent; border-top-color: var(--gold); border-right-color: var(--gold); animation: spin 0.8s linear infinite; }

  .err { margin: 0; color: var(--danger); max-width: 360px; text-align: center; font-size: 13px; }
  @media (prefers-reduced-motion: reduce) { .ring, .steps li.current .tick, .dots::after { animation: none; } }
</style>
