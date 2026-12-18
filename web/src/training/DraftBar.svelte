<script>
  import { onMount } from 'svelte';
  import { api } from '../lib/api.js';
  import { Training } from '../lib/training.svelte.js';

  let { workout, onResume } = $props();
  let items = $state([]);
  let pending = $state(false);
  let error = $state('');
  async function load() {
    try {
      items = await api('GET', '/api/drafts');
      error = '';
    } catch {
      error = 'Entwürfe konnten nicht geladen werden.';
    }
  }
  onMount(() => { if (!workout.sets.length) load(); });

  async function select(item, resume) {
    if (pending || workout.busy || workout.sets.length) return;
    if (!resume && !confirm('Diesen Trainingsentwurf endgültig verwerfen?')) return;
    pending = true;
    try {
      const path = '/api/drafts/' + item.id;
      if (resume) {
        const entry = await api('GET', path);
        if (!workout.sets.length && !workout.busy) onResume(new Training(null, {id:item.id,...entry}));
      } else {
        await api('DELETE', path, {revision:item.revision});
        await load();
      }
    } catch {
      error = 'Entwurf nicht verfügbar oder inzwischen geändert. Bitte Liste neu laden.';
    } finally {
      pending = false;
    }
  }
</script>

{#if !workout.sets.length && !workout.busy}
  {#each items as item (item.id)}
    <div class="draft" data-draft={item.id}>
      <span><b>Training fortsetzen?</b> {item.count} {item.count === 1 ? 'Satz' : 'Sätze'} · {new Date(item.updated).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})}</span>
      <button disabled={pending} onclick={()=>select(item,false)}>Verwerfen</button>
      <button class="primary" disabled={pending} onclick={()=>select(item,true)}>Fortsetzen</button>
    </div>
  {/each}
  {#if error}<div class="draft" role="alert">{error}<button onclick={load}>Neu laden</button></div>{/if}
{:else if !workout.sent && workout.error}
  <div class="draft" role="alert">{workout.error}<button disabled={workout.saving} onclick={()=>workout.save()}>Erneut speichern</button></div>
{/if}

<style>
  .draft { display:flex; flex-wrap:wrap; gap:10px; align-items:center; padding:14px 18px; margin:14px 0; border-radius:14px; border:1px solid var(--line); background:#191c20; font-size:14px }
  span { flex:1 1 270px; color:var(--soft) }
  b { color:var(--cyan); margin-right:6px }
  button { min-height:34px }
</style>
