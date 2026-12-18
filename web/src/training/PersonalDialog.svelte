<script>
  // Personal profile (calibration) of the selected exercise. texts come from personalTexts().
  let {
    open = $bindable(false),
    texts,
    resetHidden,
    learnDisabled,
    learnPrimary,
    acceptHidden,
    onReset,
    onLearn,
    onAccept,
  } = $props();

  let dialog;
  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });
</script>

<dialog id="personal" aria-labelledby="personalHeading" bind:this={dialog} onclose={() => (open = false)}>
  <div class="row">
    <h2 id="personalHeading">{texts?.personalHeading ?? 'Bewegungsprofil'}</h2>
    <button id="personalClose" aria-label="Schließen" onclick={() => (open = false)}>×</button>
  </div>
  <h3 id="personalName">{texts?.personalName ?? ''}</h3>
  <p class="small" id="personalProfile">{texts?.personalProfile ?? ''}</p>
  <div id="personalValues">{texts?.personalValues ?? ''}</div>
  <p id="personalHow">{texts?.personalHow ?? ''}</p>
  <p class="small" id="personalNote">{texts?.personalNote ?? ''}</p>
  <div class="row">
    <button id="resetPersonal" hidden={resetHidden} onclick={onReset}>Standardwerte</button><button
      id="learn"
      class:primary={learnPrimary}
      disabled={learnDisabled}
      onclick={onLearn}>{texts?.learn ?? 'Neu messen'}</button
    ><button id="acceptPersonal" class="primary" hidden={acceptHidden} onclick={onAccept}>Übernehmen</button>
  </div>
</dialog>
