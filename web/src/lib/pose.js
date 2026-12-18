// MediaPipe is loaded only after the user connects a video source. The files are served
// from web/public/vendor, outside the bundle, so the import URL is built at run time.
// In the e2e build a scripted pose replaces the model; current() names the selected profile.
export async function loadPose(current = () => 'curl') {
  if (import.meta.env.MODE === 'e2e') {
    const { scriptedPose } = await import('./scripted-pose.js')
    return scriptedPose(current)
  }
  const local = (name) => new URL('vendor/' + name, document.baseURI).href
  const { PoseLandmarker } = await import(/* @vite-ignore */ local('vision.mjs'))
  return PoseLandmarker.createFromOptions(
    { wasmLoaderPath: local('loader.js'), wasmBinaryPath: local('vision.wasm') },
    {
      baseOptions: { modelAssetPath: local('pose.task'), delegate: 'CPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
    },
  )
}
