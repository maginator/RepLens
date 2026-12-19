<script>
  import { reportView } from './report.js';
  import { t } from '../../../shared/i18n.js';

  // sets: recorded sets; selected: index shown; shown: whether any set ended since the last reset.
  let {
    sets,
    selected = $bindable(0),
    shown,
    correctDisabled,
    reviewDisabled,
    onCorrect,
    onExport,
    onReviewOpen,
  } = $props();

  const current = $derived(shown ? sets[selected] : null);
  // While the report is hidden (after „Neues Training“) it keeps its last content, as before.
  let last = null;
  const view = $derived.by(() => (current ? (last = reportView(current)) : last));
  let actual = $state(null);
  let actualInput;

  // The correction field shows the stored total whenever the set or its total changes.
  $effect(() => {
    if (current) actual = current.count ?? null;
  });

  function correct() {
    if (!actualInput.reportValidity()) return;
    onCorrect(actualInput.valueAsNumber);
  }
</script>

<section id="report" hidden={!shown}>
  <div class="row">
    <h2>{t('report.title')}</h2>
    <select id="sets" aria-label={t('report.pickSet')} value={String(selected)} onchange={(e) => (selected = Number(e.currentTarget.value))}>
      {#each sets as set, i (i)}
        <option value={String(i)}>{set.label}</option>
      {/each}
    </select><button id="export" onclick={onExport}>{t('report.export')}</button>
  </div>
  <p id="result">{view?.result ?? ''}</p>
  <p id="feedback">{view?.feedback ?? ''}</p>
  <div class="tablebox">
    <table>
      <thead id="thead">
        {#if view?.head}
          <tr>{#each view.head as text, i (i)}<th>{text}</th>{/each}</tr>
        {/if}
      </thead>
      <tbody id="tbody">
        {#each view?.rows ?? [] as row, i (i)}
          <tr>{#each row as text, j (j)}<td>{text}</td>{/each}</tr>
        {/each}
      </tbody>
    </table>
  </div>
  <div class="row" id="correctRow">
    <label
      ><span id="correctLabel">{view?.correctLabel ?? t('report.amount')}</span
      ><input
        id="actual"
        type="number"
        min="0"
        required
        step={view?.step ?? 1}
        disabled={correctDisabled}
        bind:value={actual}
        bind:this={actualInput}
      /></label
    ><button id="correct" disabled={correctDisabled} onclick={correct}>{t('report.correct')}</button
    ><button id="reviewReport" disabled={reviewDisabled} onclick={onReviewOpen}>{t('report.reviewAll')}</button>
  </div>
  <p class="small" id="meta">{view?.meta ?? ''}</p>
</section>
