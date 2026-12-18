import { readCamera } from '../lib/stream.js';

// Each connection owns its callbacks. Closing a source invalidates late frames,
// user-media prompts and model loads, even across a rapid camera switch.
export class CameraSource {
  pose = null;
  stream = null;
  receiver = null; // AbortController of the IP camera stream
  token = 0;
  videoTime = -1;
  lastProcess = 0;
  wake = null;
  scale = null; // cm per normalised image height, from the scale calibration

  stop() {
    this.token++;
    this.receiver?.abort();
    this.receiver = null;
    this.stream?.getTracks?.().forEach((track) => track.stop());
    this.stream = null;
    this.videoTime = -1;
    this.scale = null;
  }

  dispose() {
    this.stop();
    this.pose?.close?.();
    this.wake?.release().catch(() => {});
  }

  receive(ipCamera, imageResized, interrupted) {
    const key = this.token;
    const controller = new AbortController();
    this.receiver = controller;
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d', { alpha: false });
    const feed = { canvas, serial: 0, protocol: ipCamera.secure ? 'RTSPS' : 'RTSP' };
    return new Promise((resolve, reject) => {
      controller.signal.addEventListener('abort', () => reject(Error('Abgebrochen')), { once: true });
      readCamera(ipCamera.id, controller.signal, (bitmap) => {
        const resized = canvas.width !== bitmap.width || canvas.height !== bitmap.height;
        if (resized) {
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
        }
        ctx.drawImage(bitmap, 0, 0);
        feed.serial++;
        if (feed.serial === 1) resolve(feed);
        else if (resized) imageResized();
      }).catch((err) => {
        if (key !== this.token) return;
        if (!feed.serial) reject(err);
        else {
          interrupted();
        }
      });
    });
  }

  read(t, video, camera, format) {
    if (!this.stream || !this.pose || t - this.lastProcess <= 0.038) return;
    const serial = this.stream.canvas ? this.stream.serial : video.currentTime;
    if ((this.stream.canvas || video.readyState >= 2) && serial !== this.videoTime) {
      this.videoTime = serial;
      this.lastProcess = t;
      const { image, width, height } = camera.grab(this.stream, format);
      const p = this.pose.detectForVideo(image, performance.now()).landmarks[0];
      return { p, width, height };
    } else if (t - this.lastProcess > 1) {
      const { width, height } = camera.layerSize();
      return { p: null, width, height, stalled: true };
    }
  }
}
