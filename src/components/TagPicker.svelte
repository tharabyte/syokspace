<script lang="ts">
  // Type @ in a note or reply to tag a traveller: a short list of matches, nearby people first.
  // It sits above the box it belongs to; arrows choose, Enter or Tab picks, Escape closes.
  import { tick } from 'svelte';
  import { findPeople, type Person } from '../lib/notes.svelte';
  import Avatar from './Avatar.svelte';
  let { box, text = $bindable(), prefer = [] }: { box: HTMLTextAreaElement | undefined; text: string; prefer?: Person[] } = $props();

  let q = $state<string | null>(null);
  let from = 0;
  let sel = $state(0);
  const matches = $derived(q === null ? [] : findPeople(q, prefer, 6));

  function check() {
    if (!box) return;
    const before = text.slice(0, box.selectionStart);
    const m = /(^|\s)@([a-z0-9_.]{0,30})$/i.exec(before);
    if (!m) { q = null; return; }
    if (q !== m[2]) sel = 0;
    q = m[2];
    from = box.selectionStart - m[2].length - 1;
  }

  async function pick(p: Person) {
    if (!box) return;
    const end = box.selectionStart;
    const insert = `@${p.handle} `;
    text = text.slice(0, from) + insert + text.slice(end);
    q = null;
    await tick();
    const at = from + insert.length;
    box.focus();
    box.setSelectionRange(at, at);
  }

  $effect(() => {
    const b = box;
    if (!b) return;
    const onInput = () => check();
    // runs before the box's own keys (Cmd+Enter) and before dialogs see Escape
    const onKey = (e: KeyboardEvent) => {
      if (q === null || !matches.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { sel = (sel + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length; }
      else if ((e.key === 'Enter' && !e.metaKey && !e.ctrlKey) || e.key === 'Tab') { pick(matches[sel]); }
      else if (e.key === 'Escape') { q = null; }
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onBlur = () => setTimeout(() => { if (document.activeElement !== b) q = null; }, 150);
    b.addEventListener('input', onInput);
    b.addEventListener('click', onInput);
    b.addEventListener('keydown', onKey);
    b.addEventListener('blur', onBlur);
    return () => { b.removeEventListener('input', onInput); b.removeEventListener('click', onInput); b.removeEventListener('keydown', onKey); b.removeEventListener('blur', onBlur); };
  });
</script>

{#if q !== null && matches.length}
  <div class="tags" role="listbox" aria-label="Tag a traveller">
    {#each matches as p, i (p.id)}
      <button class="opt" class:on={i === sel} role="option" aria-selected={i === sel} onmousedown={(e) => { e.preventDefault(); pick(p); }} onmouseenter={() => (sel = i)}>
        <Avatar name={p.name} size={22} />
        <span class="n">{p.name}</span>
        <span class="h">@{p.handle}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .tags {
    position: absolute; left: 8px; right: 8px; bottom: calc(100% + 6px); z-index: 5;
    display: grid; gap: 2px; padding: 4px; border-radius: 12px; background: #0c1020; border: 1px solid var(--line-strong); box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6);
  }
  .opt { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 8px; text-align: left; min-width: 0; }
  .opt.on { background: rgba(255, 255, 255, 0.07); }
  .n { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .h { margin-left: auto; font-size: 11.5px; color: var(--text-3); white-space: nowrap; }
</style>
