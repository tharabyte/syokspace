<script lang="ts">
  // Bits UI's Dialog handles focus, Escape, outside clicks and screen readers.
  import { Dialog } from 'bits-ui';
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { ui, toast } from '../lib/ui.svelte';
  import { signIn } from '../lib/notes.svelte';

  type Step = 'start' | 'sent' | 'name';
  let step = $state<Step>('start');
  let email = $state('');
  let name = $state('');
  let handle = $state('');
  let handleTouched = $state(false);
  let via = $state('');
  const validEmail = $derived(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  const validHandle = $derived(/^[a-z0-9_]{3,20}$/.test(handle));

  // each time it opens, start from the beginning
  $effect.pre(() => { if (ui.signInOpen) { step = 'start'; } });

  $effect(() => {
    if (!handleTouched) handle = name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20);
  });

  function sendLink(e: Event) {
    e.preventDefault();
    if (!validEmail) return;
    via = 'email';
    step = 'sent';
  }
  function provider(p: string) {
    via = p;
    email = `${p.toLowerCase()}-account`;
    step = 'name';
  }
  function finish(e: Event) {
    e.preventDefault();
    if (!name.trim() || !validHandle) return;
    signIn({ name: name.trim(), handle, email });
    ui.signInOpen = false;
    toast(`Welcome, ${name.trim().split(' ')[0]}. Your ship now carries your colour and name.`);
  }
</script>

<Dialog.Root bind:open={() => ui.signInOpen, (v) => (ui.signInOpen = v)}>
<Dialog.Portal>
<Dialog.Overlay forceMount>
  {#snippet child({ props, open })}
    {#if open}<div {...props} class="scrim" transition:fade={{ duration: 180 }}></div>{/if}
  {/snippet}
</Dialog.Overlay>
<Dialog.Content forceMount aria-label="Sign in">
  {#snippet child({ props, open })}
  {#if open}
<div {...props} class="modal glass" transition:scale={{ start: 0.95, duration: 220, easing: cubicOut }}>
  <Dialog.Close>
    {#snippet child({ props })}
      <button {...props} class="close icon-btn" aria-label="Close">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    {/snippet}
  </Dialog.Close>

  {#if step === 'start'}
    <h2>Leave your mark on the sky</h2>
    <p class="lead">Reading is open to everyone. To write notes and replies, sign in. No password.</p>
    <div class="providers">
      <button class="btn btn-ghost" onclick={() => provider('Google')}>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"/></svg>
        Continue with Google
      </button>
      <button class="btn btn-ghost" onclick={() => provider('Apple')}>
        <svg width="15" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM13.9 4.9c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z"/></svg>
        Continue with Apple
      </button>
    </div>
    <div class="or"><span>or</span></div>
    <form onsubmit={sendLink}>
      <label for="email">Email</label>
      <input id="email" type="email" bind:value={email} placeholder="you@example.com" autocomplete="email" />
      <button class="btn btn-primary wide" disabled={!validEmail}>Email me a sign-in link</button>
    </form>
    <p class="fine">This is a test build. Nothing is sent anywhere; your notes stay in this browser.</p>
  {:else if step === 'sent'}
    <div class="sent">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--gold)" stroke-width="1.5" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
      <h2>Check your inbox</h2>
      <p class="lead">We sent a sign-in link to <strong>{email}</strong>. It works for 15 minutes.</p>
      <button class="btn btn-primary wide" onclick={() => (step = 'name')}>Open the link (test build)</button>
      <button class="btn btn-ghost wide" onclick={() => (step = 'start')}>Use a different email</button>
    </div>
  {:else}
    <h2>What should we call you?</h2>
    <p class="lead">{via === 'email' ? 'Signed in with your email.' : `Signed in with ${via}.`} This is how your notes are signed.</p>
    <form onsubmit={finish}>
      <label for="name">Display name</label>
      <input id="name" bind:value={name} placeholder="Aina Rahman" maxlength="40" autocomplete="name" />
      <label for="handle">Handle</label>
      <div class="handle">
        <span>@</span>
        <input id="handle" bind:value={handle} oninput={() => (handleTouched = true)} placeholder="aina" maxlength="20" autocomplete="off" />
      </div>
      {#if handle && !validHandle}<p class="err">3 to 20 lowercase letters, numbers or underscores.</p>{/if}
      <button class="btn btn-primary wide" disabled={!name.trim() || !validHandle}>Start writing</button>
    </form>
  {/if}
</div>
  {/if}
  {/snippet}
</Dialog.Content>
</Dialog.Portal>
</Dialog.Root>

<style>
  .scrim { position: fixed; inset: 0; z-index: 60; background: rgba(2, 3, 10, 0.55); }
  .modal {
    position: fixed; z-index: 61; left: 50%; top: 50%; translate: -50% -50%;
    width: min(420px, calc(100vw - 24px)); padding: 32px 28px 24px; border-radius: 22px;
    background: var(--glass-strong);
  }
  @keyframes pop { from { opacity: 0; transform: translate(-50%, -48%) scale(0.98); } to { opacity: 1; transform: translate(-50%, -50%); } }
  .close { position: absolute; top: 12px; right: 12px; color: var(--text-2); }
  h2 { margin: 0; font-family: var(--serif); font-weight: 700; font-size: 21px; line-height: 1.2; letter-spacing: -0.04em; color: #f7f4ec; }
  .lead { margin: 10px 0 22px; color: var(--text-2); font-size: 12.5px; }
  .providers { display: grid; gap: 8px; }
  .providers .btn { height: 44px; border-radius: 12px; }
  .or { display: flex; align-items: center; gap: 12px; margin: 18px 0; color: var(--text-3); font-size: 12px; }
  .or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--line-strong); }
  form { display: grid; gap: 8px; }
  label { font-size: 12px; color: var(--text-2); margin-top: 4px; }
  input {
    height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--line-strong);
    background: rgba(255,255,255,0.04); outline: 0; transition: border-color 0.15s;
  }
  input:focus { border-color: rgba(243, 201, 122, 0.5); }
  .handle { display: flex; align-items: center; border: 1px solid var(--line-strong); border-radius: 12px; background: rgba(255,255,255,0.04); padding-left: 14px; }
  .handle:focus-within { border-color: rgba(243, 201, 122, 0.5); }
  .handle span { color: var(--text-3); }
  .handle input { border: 0; background: none; flex: 1; padding-left: 2px; }
  .wide { width: 100%; height: 44px; border-radius: 12px; margin-top: 10px; }
  .fine { margin: 16px 0 0; color: var(--text-3); font-size: 11.5px; text-align: center; }
  .sent { display: grid; justify-items: start; }
  .sent h2 { margin-top: 14px; }
  .err { margin: 0; color: var(--danger); font-size: 12px; }
</style>
