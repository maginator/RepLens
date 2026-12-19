<script>
  import { t } from '../../../shared/i18n.js';
  import Icon from '../components/Icon.svelte';
  import { mappingPicker, profileLabel } from '../../../shared/preferences.js';

  let { title, imported, rows, progress, next, busy, connected, onStop, onImport, onSelect, onAssign } = $props();

  let editing = $state.raw(null);
  const supported = $derived(rows.filter((row) => row.item.profile));
  const completed = $derived(supported.filter((row) => row.full).length);
  const picker = (item, disabled) => (cell) => {
    const select = mappingPicker(item, (id) => onAssign(item, id));
    select.disabled = disabled;
    cell.append(select);
    return () => select.remove();
  };
</script>

<section id="planbox" class="pageShell" aria-labelledby="planTitle">
  <div class="row heading">
    <div>
      <span class="kicker">{t('plan.kicker', { source: imported ? 'openGym' : t('plan.standard') })}</span>
      <h1 id="planTitle" class="pageTitle">{title}</h1>
    </div>
    <button id="gymOpen" aria-haspopup="dialog" disabled={busy} onclick={onImport}>
      <Icon name="opengym" size={18} /> {t('plan.import')}
    </button>
  </div>
  {#if connected}
    <div class="row connected">
      <a href="#/">● {t('plan.cameraActive')}</a>
      <button onclick={onStop} disabled={busy}>{t('common.cameraOff')}</button>
    </div>
  {/if}
  <div class="summary">
    <div>
      <span id="progress">{progress}</span>
      <progress value={completed} max={supported.length || 1} aria-label={t('plan.completedLabel')}></progress>
    </div>
    {#if next}
      <button class="primary" id="next" disabled={busy} onclick={() => onSelect(next.item)}>
        {next.text}<Icon name="next" size={17} />
      </button>
    {:else if supported.length}
      <strong>{t('plan.allDone')}</strong>
    {/if}
  </div>
  <ol id="routine">
    {#each rows as row, index (row.item.key)}
      {@const item = row.item}
      <li class:chosen={row.chosen} class:done={row.full}>
        <button class="exercise" disabled={busy || !item.profile} aria-current={row.chosen ? 'step' : undefined}
          onclick={() => onSelect(item)}>
          <span class="number" aria-hidden="true">
            {#if row.full}<Icon name="done" size={18} />{:else}{String(index + 1).padStart(2, '0')}{/if}
          </span>
          <span class="description">
            <b>{item.name}</b>
            <span class="prescription">{item.goal} · {item.load}</span>
          </span>
          <span class="state">
            {#if item.profile}
              <span>{t('plan.setsInfo', { info: row.info })}</span>
              <progress max={row.total} value={row.completed} aria-label={t('plan.setsLabel')}></progress>
            {/if}
            {#if row.full || !item.profile}<span>{row.result}</span>{/if}
          </span>
          {#if item.profile}<Icon name="next" size={18} />{/if}
        </button>
        {#if item.eligible}
          <div class="profile">
            {#if item.automatic && !item.manual}
              <div class="match">
                <span>{t('mapping.auto', { name: profileLabel(item.automatic) })}</span>
                <button disabled={busy} aria-expanded={editing === item}
                  onclick={() => editing = editing === item ? null : item}>
                  {editing === item ? t('common.close') : t('mapping.edit')}
                </button>
              </div>
            {/if}
            {#if !item.automatic || item.manual || editing === item}
              <div {@attach picker(item, busy)}></div>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ol>
</section>

<style>
  .heading { margin-bottom: 20px; }
  .heading > div { min-width: 0; }
  #planTitle { margin: 4px 0 0; }
  button { display: flex; align-items: center; gap: 9px; font-size: 14px; }
  button :global(svg) { flex-shrink: 0; }
  #gymOpen :global(svg), .done .state, .connected { color: var(--cyan); }
  .connected { margin: 14px 0; font-size: 14px; }
  .connected button { min-height: 34px; }
  .summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 18px 22px;
  }
  .summary > div { flex: 1 1 250px; display: grid; gap: 10px; max-width: 45%; font-weight: 600; }
  #next { min-width: 0; justify-content: space-between; padding-block: 10px; overflow-wrap: anywhere; text-align: left; }
  progress {
    width: 100%;
    height: 6px;
    background: #373a3f;
    color: var(--cyan);
    border: 0;
    border-radius: 6px;
    overflow: hidden;
    appearance: none;
  }
  progress::-webkit-progress-bar { background: #373a3f; }
  progress::-webkit-progress-value { background: var(--cyan); }
  progress::-moz-progress-bar { background: var(--cyan); }
  ol { margin: 18px 0; display: grid; padding: 0; list-style: none; gap: 8px; }
  li {
    min-width: 0;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: #16181b;
    overflow-wrap: anywhere;
  }
  li:has(button:enabled:hover) { border-color: #676b71; background: #1c1f23; }
  li.chosen { background: #291f1c; border-color: #90553f; }
  .exercise {
    width: 100%;
    display: grid;
    grid-template-columns: 38px minmax(0, 1fr) minmax(130px, 17%) 18px;
    gap: 18px;
    padding: 16px 20px;
    text-align: left;
    background: transparent;
    border: none;
    color: var(--soft);
    font-weight: 450;
  }
  .exercise:disabled { opacity: 0.8; }
  .number {
    display: grid;
    place-items: center;
    height: 38px;
    background: #25282d;
    border-radius: 11px;
    font: 600 14px ui-monospace, monospace;
  }
  .chosen .number { background: var(--lime); color: #28120b; }
  .done .number { color: var(--cyan); background: #19302d; }
  .description, .state { display: grid; gap: 4px; }
  .description b { color: var(--ink); font-size: 16px; }
  .chosen .description b { color: var(--lime); }
  .state { gap: 7px; font-size: 13px; }
  .state progress { height: 4px; }
  .profile { margin: -6px 20px 14px 76px; }
  .match { display: flex; align-items: center; gap: 12px; color: var(--cyan); font-size: 13px; }
  .match button { flex: 0 0 auto; min-width: max-content; min-height: 32px; font-size: inherit; background: transparent; padding: 0 10px; }
  .match + div { margin-top: 8px; }
  .profile :global(select) { width: min(100%, 360px); min-height: 36px; font-size: 13px; color: var(--cyan); }
  @media (max-width: 650px) {
    .summary { flex-direction: column; align-items: stretch; gap: 16px; padding: 16px; }
    .summary > div { flex: auto; max-width: none; }
    .exercise { grid-template-columns: 32px minmax(0, 1fr) 16px; gap: 8px 12px; padding: 14px 12px; }
    .number { height: 32px; }
    .description b { font-size: 15px; }
    .prescription, .state { font-size: 12px; }
    .state { grid-area: 2 / 2; display: flex; align-items: center; flex-wrap: wrap; }
    .state progress { width: 50px; }
    .profile { margin: 0 12px 12px; }
    .match { justify-content: space-between; }
  }
</style>
