// MediaPipe is loaded only after the user connects a video source.
export async function loadPose() {
  const { PoseLandmarker } = await import('./vendor/vision.mjs')
  const local = (name) => new URL('./vendor/' + name, import.meta.url).href
  return PoseLandmarker.createFromOptions(
    { wasmLoaderPath: local('loader.js'), wasmBinaryPath: local('vision.wasm') },
    {
      baseOptions: { modelAssetPath: local('pose.task'), delegate: 'CPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
    },
  )
}
