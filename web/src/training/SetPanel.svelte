<script>
  import { t, formatNumber } from '../../../shared/i18n.js';
  // Live panel beside the camera: exercise choice, counter, weight, phase strip, angle
  // curve, tempo of the last repetition and the start/stop button.
  // view: control states from TrainingView; live: values the camera loop updates.
  let {
    chart = $bindable(),
    weight = $bindable(),
    exercise = $bindable(),
    choices,
    texts,
    phases,
    live,
    view,
    focused,
    weightMax,
    weightLabel,
    noticeHere,
    onExercise,
    onTune,
    onFocus,
    onStopCamera,
    onStart,
    onReviewQuick,
    onStep,
  } = $props();

  let weightInput, innerWidth = $state(1024);

  export function weightValid() {
    return weightInput.reportValidity();
  }

  // Long loads shrink so they fit the field.
  const weightSize = $derived.by(() => {
    const digits = weight == null ? 0 : String(weight).replace('.', ',').length;
    if (digits < 4) return '';
    if (innerWidth < 740) return digits >= 5 ? '26px' : '34px';
    return 'min(' + (digits >= 5 ? '3.4vw' : '4.4vw') + ', ' + (digits >= 5 ? '49px' : '64px') + ')';
  });

  function start(event) {
    event.currentTarget.blur();
    onStart();
  }
</script>

<svelte:window bind:innerWidth />

<aside>
  <div>
    <div class="row">
      <div id="status" class="kicker">{view.status}</div>
      <span class="small" id="frameSize">{view.frameSize}</span><span id="focusRest" hidden={view.restHidden}>{live.focusRest}</span
      ><button id="focus" hidden={view.focusHidden} aria-pressed={String(focused)} onclick={onFocus}>{t(focused ? 'set.back' : 'set.focus')}</button
      ><button hidden={view.stopHidden} id="stopCamera" disabled={view.stopDisabled} onclick={onStopCamera}>{t('common.cameraOff')}</button>
    </div>
    <div class="exercisePick">
      <h1 id="title">{texts.title}</h1>
      <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg><select
        id="exercise"
        aria-label={t('set.pickExercise')}
        bind:value={exercise}
        disabled={view.controlsDisabled}
        onchange={(e) => onExercise(e.currentTarget.value)}
      >
        {#if choices.planned.length}
          <optgroup label={choices.title}>
            {#each choices.planned as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
          </optgroup>
        {/if}
        <optgroup label={t('set.moreExercises')}>
          {#each choices.free as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
        </optgroup>
      </select>
    </div>
    <p id="target">{view.target}</p>
    <button id="tune" aria-haspopup="dialog" disabled={view.tuneDisabled} onclick={onTune}>{view.tune}</button>
    <div id="forearm" hidden={texts.forearmHidden}>
      {t('set.forearm')} <strong id="inclination">{live.inclination}</strong>
    </div>
  </div>
  <div class="metrics">
    <div>
      <div class="kicker" id="countLabel">{texts.countLabel}</div>
      <div class="big" id="total">{live.total}</div>
    </div>
    <div>
      <label for="weight" class="kicker" id="loadLabel">{weightLabel}</label>
      <div class="weightEdit">
        <input
          id="weight"
          type="number"
          step="any"
          min="0"
          max={weightMax}
          inputmode="decimal"
          placeholder="–"
          aria-label={t('set.weightLabel')}
          style:font-size={weightSize}
          disabled={view.weightDisabled}
          bind:value={weight}
          bind:this={weightInput}
        />
        <div>
          <button id="heavier" aria-label={t('set.heavier', { step: formatNumber(0.5) })} disabled={view.weightDisabled} onclick={() => onStep(0.5)}>+</button
          ><button id="lighter" aria-label={t('set.lighter', { step: formatNumber(0.5) })} disabled={view.weightDisabled} onclick={() => onStep(-0.5)}>−</button>
        </div>
      </div>
    </div>
  </div>
  <div id="phase">{#each phases as label, i (i)}<span class:on={live.phase === i + 1}>{label}</span>{/each}</div>
  <div id="readout">
    <div class="row">
      <b id="chartLabel">{texts.chartLabel}</b><span id="joint">{texts.joint}</span><b id="degrees">{live.degrees}</b>
    </div>
    <canvas id="chart" bind:this={chart}></canvas>
  </div>
  <div id="tempoBox" hidden={live.tempoHidden}>
    <div class="row tempo">
      <div><span class="small" id="first">{texts.first}</span><b id="a">{live.a}</b></div>
      <div><span class="small" id="second">{texts.second}</span><b id="b">{live.b}</b></div>
      <div><span class="small" id="pathlabel">{texts.pathlabel}</span><b id="path">{live.path}</b></div>
    </div>
    <div class="small" id="last">{live.last}</div>
  </div>
  <div id="liveInfo">
    {#if noticeHere}<div id="notice" hidden={view.noticeHidden}><span id="cue">{live.cue}</span></div>{/if}
  </div>
  <div class="actions">
    <button class="primary" id="start" disabled={view.startDisabled} onclick={start}>{view.start}</button
    ><button id="reviewQuick" hidden={view.reviewQuickHidden} disabled={view.reviewDisabled} onclick={onReviewQuick}
      >{view.reviewQuick}</button
    >
  </div>
</aside>
