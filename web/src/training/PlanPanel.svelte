<script>
  import { mappingPicker } from '../../../shared/preferences.js';

  // rows: { item, chosen, info, result } per plan slot; next: { item, text } or null.
  let { title, rows, progress, next, busy, onSelect, onAssign } = $props();

  // The profile picker comes from shared/preferences.js as a ready <select>.
  const picker = (item, disabled) => (cell) => {
    const select = mappingPicker(item, (id) => onAssign(item, id));
    select.disabled = disabled;
    cell.append(select);
    return () => select.remove();
  };
</script>

{#snippet name(item)}{#if item.profile}<button disabled={busy} onclick={() => onSelect(item)}>{item.name}</button>{:else}{item.name}{/if}{/snippet}

<section id="planbox">
  <div class="row">
    <h2 id="planTitle">{title}</h2>
    <span id="progress">{progress}</span><button id="next" hidden={!next || busy} onclick={() => next && onSelect(next.item)}
      >{next?.text ?? ''}</button
    >
  </div>
  <div class="tablebox">
    <table>
      <thead>
        <tr>
          <th>Übung auswählen</th>
          <th>Ziel</th>
          <th>Plangewicht</th>
          <th>Sätze</th>
          <th>Stand</th>
        </tr>
      </thead>
      <tbody id="routine">
        {#each rows as row (row.item.key)}
          <tr class:chosen={row.chosen}>
            {#if row.item.eligible}
              <td {@attach picker(row.item, busy)}>{@render name(row.item)}</td>
            {:else}
              <td>{@render name(row.item)}</td>
            {/if}
            <td>{row.item.goal}</td>
            <td>{row.item.load}</td>
            <td>{row.info}</td>
            <td>{row.result}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="small">
    Es zählen die geplanten Sätze mit einem Wert über null, bei einseitigen Übungen je Seite.
    Über „openGym“ kannst du deine Routinen laden. Gespeicherte Entwürfe kannst du nach dem Neuladen fortsetzen.
    Exportiere sie bei Bedarf als CSV.
  </p>
</section>
