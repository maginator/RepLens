<script>
  import { onMount } from 'svelte';
  import { api } from '../lib/api.js';
  import { Training } from '../lib/training.svelte.js';
  import { t, formatDate } from '../../../shared/i18n.js';

  let { workout, onResume } = $props();
  let items = $state([]);
  let pending = $state(false);
  let error = $state('');
  async function load() {
    try {
      items = await api('GET', '/api/drafts');
      error = '';
    } catch {
      error = t('draft.loadFailed');
    }
  }
  onMount(() => { if (!workout.sets.length) load(); });

  async function select(item, resume) {
    if (pending || workout.busy || workout.sets.length) return;
    if (!resume && !confirm(t('draft.discardConfirm'))) return;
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
      error = t('draft.unavailable');
    } finally {
      pending = false;
    }
  }
</script>

{#if !workout.sets.length && !workout.busy}
  {#each items as item (item.id)}
    <div class="draft" data-draft={item.id}>
      <span><b>{t('draft.resume')}</b> {t('draft.sets', { count: item.count })} · {formatDate(new Date(item.updated), { dateStyle: 'short', timeStyle: 'short' })}</span>
      <button disabled={pending} onclick={()=>select(item,false)}>{t('draft.discard')}</button>
      <button class="primary" disabled={pending} onclick={()=>select(item,true)}>{t('draft.continue')}</button>
    </div>
  {/each}
  {#if error}<div class="draft" role="alert">{error}<button onclick={load}>{t('draft.reload')}</button></div>{/if}
{:else if !workout.sent && workout.error}
  <div class="draft" role="alert">{workout.error}<button disabled={workout.saving} onclick={()=>workout.save()}>{t('draft.saveAgain')}</button></div>
{/if}

<style>
  .draft { display:flex; flex-wrap:wrap; gap:10px; align-items:center; padding:14px 18px; margin:14px 0; border-radius:14px; border:1px solid var(--line); background:#191c20; font-size:14px }
  span { flex:1 1 270px; color:var(--soft) }
  b { color:var(--cyan); margin-right:6px }
  button { min-height:34px }
</style>
