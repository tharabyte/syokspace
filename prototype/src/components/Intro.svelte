<script lang="ts">
  import { ui, world } from '../lib/ui.svelte';
  import { store } from '../lib/notes.svelte';

  const stars = world.universe!.stars.count;
  const galaxies = world.universe!.cat.count;
  const notes = $derived(store.notes.length);

  function begin() {
    localStorage.setItem('syok.introSeen', '1');
    ui.intro = false;
  }
</script>

<div class="intro">
  <div class="card">
    <p class="eyebrow">Your ship is just outside the Solar System</p>
    <h1>The universe, as far as you want to fly.</h1>
    <p class="body">
      {stars.toLocaleString()} real stars and {galaxies.toLocaleString()} real galaxies, each where astronomers measured it. Past the catalogues, the rest is generated and stays put. Leave a note on any star or galaxy. Nobody owns one.
    </p>
    <div class="facts">
      <div><strong>{notes}</strong><span>notes out there</span></div>
      <div><strong>∞</strong><span>no edge</span></div>
      <div><strong>280</strong><span>characters a note</span></div>
    </div>
    <button class="btn btn-primary begin" onclick={begin}>Start flying</button>
    <p class="how">W or scroll for throttle · Drag to steer · Click anything to open it</p>
  </div>
</div>

<style>
  .intro {
    position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; padding: 20px;
    background: radial-gradient(ellipse at center, rgba(2, 3, 10, 0.45) 0%, rgba(2, 3, 10, 0.8) 70%);
    -webkit-backdrop-filter: blur(14px) saturate(120%); backdrop-filter: blur(14px) saturate(120%);
    animation: fade 0.8s;
  }
  .card { max-width: 600px; text-align: center; animation: rise 0.8s 0.2s both; }
  .eyebrow { margin: 0; font-size: 11.5px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--gold); }
  h1 { margin: 14px 0 0; font-family: var(--serif); font-weight: 700; font-size: clamp(26px, 4.4vw, 40px); line-height: 1.12; letter-spacing: -0.05em; color: #f8f5ee; }
  .body { margin: 18px auto 0; max-width: 480px; color: var(--text-2); font-size: 13px; line-height: 1.7; }
  .facts { display: flex; justify-content: center; gap: 34px; margin: 28px 0 30px; }
  .facts div { display: flex; flex-direction: column; }
  .facts strong { font-family: var(--serif); font-weight: 700; font-size: 24px; letter-spacing: -0.04em; color: #f8f5ee; line-height: 1; }
  .facts span { margin-top: 4px; font-size: 12px; color: var(--text-3); }
  .begin { height: 46px; padding: 0 28px; font-size: 14.5px; }
  .how { margin: 16px 0 0; font-size: 12px; color: var(--text-3); }
</style>
