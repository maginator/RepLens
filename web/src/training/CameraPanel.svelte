<script>
  import { t } from '../../../shared/i18n.js';
  import { frameGeometry } from '../../../shared/camera.js';
  import { drawOverlay } from '../lib/drawing.js';

  // The camera image with its overlay. Shows the webcam video directly, or draws every
  // frame into a canvas when the image comes from an IP camera, is cropped or rotated.
  // focused: focus mode, which hides everything but the camera and the live values.
  let {
    video = $bindable(),
    focused = $bindable(false),
    live,
    standbyHidden,
    standbyHint,
    connectText,
    connectPrimary,
    webcamHidden,
    noticeHidden,
    noticeHere,
    onConnect,
    onWebcam,
    onResize,
  } = $props();

  let frame, layer;
  let useCanvas = $state(false);

  // Current camera frame in the selected format: { image, width, height } for the pose model.
  export function grab(stream, format) {
    const input = stream.canvas || video,
      w = stream.canvas?.width || video.videoWidth,
      h = stream.canvas?.height || video.videoHeight;
    const g = frameGeometry(w, h, format);
    useCanvas = !!stream.canvas || !!g.turn || g.sw !== w;
    if (!useCanvas) return { image: video, width: w, height: h };
    if (frame.width !== g.width || frame.height !== g.height) {
      frame.width = g.width;
      frame.height = g.height;
    }
    const ctx = frame.getContext('2d', { alpha: false });
    ctx.setTransform(1, 0, 0, 1, g.width / 2, g.height / 2);
    if (g.turn) ctx.rotate((g.turn * Math.PI) / 2);
    ctx.drawImage(input, g.x, g.y, g.sw, g.sh, -g.sw / 2, -g.sh / 2, g.sw, g.sh);
    return { image: frame, width: g.width, height: g.height };
  }

  export function overlay(e, p, side, w, h, id) {
    drawOverlay(layer, e, p, side, w, h, id);
  }

  export function clearLayer() {
    layer.width = layer.width;
  }

  export function layerSize() {
    return { width: layer.width, height: layer.height };
  }

  // Camera off: back to the plain video element without a source.
  export function reset() {
    video.srcObject = null;
    useCanvas = false;
    clearLayer();
  }

  // An IP camera always draws into the canvas, also before the first grab().
  export function showCanvas() {
    useCanvas = true;
  }

  $effect(() => {
    document.body.classList.toggle('focusMode', focused);
  });
  $effect(() => () => document.body.classList.remove('focusMode'));

  function keydown(event) {
    if (event.key === 'Escape' && !document.querySelector('dialog[open]')) focused = false;
  }
</script>

<svelte:document onkeydown={keydown} />

{#snippet notice()}<div id="notice" hidden={noticeHidden}><span id="cue">{live.cue}</span></div>{/snippet}

<div id="stage">
  <video id="video" playsinline muted bind:this={video} hidden={useCanvas} onresize={onResize}></video><canvas
    id="frame"
    bind:this={frame}
    hidden={!useCanvas}
  ></canvas>
  <div id="standby" hidden={standbyHidden}>
    <div class="lens" aria-hidden="true">
      <svg viewBox="0 0 128 128">
        <circle cx="64" cy="64" r="55" stroke-dasharray="1 5.4" stroke-width="5" />
        <circle cx="64" cy="64" r="42" stroke-width="1" />
        <path d="M39 54v-5q0-5 5-5h7m26 0h7q5 0 5 5v5M39 74v5q0 5 5 5h7m26 0h7q5 0 5-5v-5" stroke-width="3" />
        <circle cx="64" cy="57" r="7" stroke-width="3" />
        <path d="M51 78a13 13 0 0 1 26 0" stroke-width="3" />
      </svg>
    </div>
    <h2>{t('camera.ready')}</h2>
    <p id="standbyHint">{standbyHint}</p>
    <div class="row">
      <button id="connect" class:primary={connectPrimary} onclick={onConnect}>{connectText}</button
      ><button id="webcam" hidden={webcamHidden} onclick={onWebcam}>{t('camera.webcam')}</button>
    </div>
  </div>
  <canvas id="layer" bind:this={layer}></canvas>
  <div id="tag">{live.tag}</div>
  <div id="clock">{live.clock}</div>
  {#if noticeHere}{@render notice()}{/if}
  <div id="countdown" hidden={live.countdownHidden}>{live.countdown}</div>
</div>
