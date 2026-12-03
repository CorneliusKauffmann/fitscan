# MediaPipe Tasks Vision (vendored)

Used by `bodyscan.js` for the camera body-fat estimate. Loaded only when the user starts a scan;
the service worker keeps these files in their own cache (`fitscan-ml-*`).

- `vision_bundle.js`, `vision_wasm_internal.js`, `vision_wasm_internal.wasm`: `@mediapipe/tasks-vision` 1.2.3 (npm), IIFE build, global `Vision`
- `pose_landmarker_full.task`: Pose Landmarker (full) model from Google's MediaPipe model storage

License: Apache License 2.0, © Google LLC. https://github.com/google-ai-edge/mediapipe
