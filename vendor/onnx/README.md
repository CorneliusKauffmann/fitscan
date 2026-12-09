# Cut-out network for the AI body-fat view

Used by `bodyai.js` (`BA.matte`) to cut the person out of the photos before they are anonymized. It runs only on the
phone and is loaded only when the AI view starts. After the first download the service worker keeps it in the
`fitscan-ml-*` model cache.

| File | What | Source | Licence |
|---|---|---|---|
| `modnet_fp16.onnx` | MODNet portrait matting, fp16 weights (13 MB) | [Xenova/modnet](https://huggingface.co/Xenova/modnet), `onnx/model_fp16.onnx`; model by [ZHKKKe/MODNet](https://github.com/ZHKKKe/MODNet) (Ke et al., AAAI 2022) | Apache 2.0, `modnet.LICENSE` |
| `ort.wasm.min.js`, `ort-wasm-simd-threaded.mjs`, `ort-wasm-simd-threaded.wasm` | onnxruntime-web 1.20.1, WebAssembly build | npm `onnxruntime-web@1.20.1`, `dist/` | MIT, `onnxruntime-web.LICENSE` |

The 8-bit version of the model (`model_quantized.onnx`) is not used: it tears holes into the body.

SHA-256:

```
25f165da9bfd30830a575f1f0490f1acd995975cb349bc02f3d79332e1fe5cf6  modnet_fp16.onnx
e66568724f8848e57cc2a56e4bea3a5b86ce3ff81b2da11eac8ed7ab02b27bd4  ort.wasm.min.js
745eb7c0ce6f18a6aa521971b2877babc7ffb27eecb58ab3bc6e5ef4692672e8  ort-wasm-simd-threaded.mjs
207d02be4591c156b0a98f024f3d58005b5b04c92274d759fb390338c63559ea  ort-wasm-simd-threaded.wasm
```
