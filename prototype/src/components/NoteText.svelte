<script lang="ts">
  // A note's words, with tags of travellers as links to their page.
  // Inside a card that is itself a button, tags are shown but not clickable.
  import { store, splitTags, type Note } from '../lib/notes.svelte';
  import { openPerson } from '../lib/ui.svelte';
  let { note, live = true }: { note: Note; live?: boolean } = $props();
  const parts = $derived((void store.notes, splitTags(note.text)));
  // a tag of you that you removed reads as plain text
  const plain = (id: string) => id === store.me?.id && store.untagged.includes(note.id);
</script>

{#each parts as p, i (i)}{#if p.person && !plain(p.person.id)}{#if live}<button class="tag" class:me={p.person.id === store.me?.id} onclick={(e) => { e.stopPropagation(); openPerson(p.person!.id); }} title="{p.person.name}">{p.text}</button>{:else}<span class="tag" class:me={p.person.id === store.me?.id}>{p.text}</span>{/if}{:else}{p.text}{/if}{/each}

<style>
  .tag { display: inline; padding: 0; font: inherit; color: var(--link); font-weight: 600; border-radius: 4px; }
  button.tag:hover { text-decoration: underline; text-underline-offset: 3px; }
  .tag.me { color: var(--ice); background: rgba(143, 227, 255, 0.1); padding: 0 3px; }
</style>
