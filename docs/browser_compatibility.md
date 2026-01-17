# R-001: WebGPU Browser Support & Fallback Strategy

## 1. Feature Detection Matrix

| Feature Check | API Call | Chrome / Edge | Firefox | Safari | Strategy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **WebGPU** | `navigator.gpu` | ✅ (v113+) | 🚧 (Nightly/Flag) | 🚧 (TP/Flag) | **Tier 1 (Platinum)** |
| **WebGL 2** | `canvas.getContext('webgl2')` | ✅ | ✅ | ✅ | **Tier 2 (Gold)** |
| **WASM SIMD** | `WebAssembly.validate(...)` | ✅ | ✅ | ✅ | **Tier 3 (Silver)** |

### Recommended Browser Tiering
- **Tier 1 (Native WebGPU)**: Chrome 113+, Edge 113+, Chrome Android 121+.
  - *Experience*: 4K @ 60fps, Real-time BM3D, Full Precision Normal Maps.
- **Tier 2 (WebGL 2 Fallback)**: Firefox Stable, Safari Stable.
  - *Experience*: 1080p @ 30fps, Simplified Denoise (Bilateral), Standard H. Eq.
- **Tier 3 (Legacy)**: Older browsers.
  - *Experience*: Static Image Analysis only (No realtime stream).

## 2. WebGL2 + WASM SIMD Fallback Architecture

If `!navigator.gpu`:

### Pipeline Degradation
| Stage | WebGPU Implementation | WebGL2 / WASM Fallback | Quality Delta |
| :--- | :--- | :--- | :--- |
| **Color Correction** | 3D LUT (Compute) | 3D LUT (Fragment Shader) | Identity (Low overhead) |
| **Denoising** | BM3D (Shared Mem) | **Smart Bilateral Filter** (GLSL) | 📉 Lower texture retention |
| **Enhancement** | Tiled CLAHE (Atomic) | **Global Histogram Eq** (GLSL) | 📉 Less local contrast |
| **Normals** | Photometric Stereo | Photometric Stereo (GLSL) | Identity |
| **Data Transfer** | Storage Buffers | **PBO (Pixel Buffer Objects)** | ⚠ Latency Spike |

### Implementation Details
1.  **GPGPU via Fragment Shaders**: Use "Ping-Pong" texture buffering for multi-pass effects.
2.  **WASM Offload**: For logic that requires global accumulation (like building the Histogram for CLAHE), read pixels to CPU (expensive!) or use WASM if visual analysis is static.
    *   *Decision*: For real-time, stick to GLSL Fragment Shaders approximations.
3.  **SIMD Optimization**: Use WASM SIMD only for the final analysis step (Gemini Nano pre-processing) on the CPU side, not for the render pipeline.

## 3. Performance Simulation (Estimated)

| Metric | WebGPU (Tier 1) | WebGL2 (Tier 2) | Delta |
| :--- | :--- | :--- | :--- |
| **Throughput** | 4K @ 60fps | 1080p @ 30fps | **8x throughput loss** |
| **Latency** | < 20ms | 45-60ms | **2-3x latency** |
| **CPU Usage** | < 5% | 15-25% | **Driver Overhead** |
| **VRAM** | 500MB | 450MB | Similar |

## 4. Action Plan for Agent 2

1.  **Abstraction Layer**: Create `IPixelPipeline` interface.
    *   `WebGPUPipeline` (Current `AeternaPipeline`)
    *   `WebGL2Pipeline` (New)
2.  **Shader Transpilation**:
    *   Not recommended. WGSL (Compute) concepts don't map to GLSL (Fragment) 1:1.
    *   *Solution*: Write specific GLSL shaders for the fallback path (Bilateral vs BM3D).
3.  **Runtime Check**:
    ```typescript
    export async function createPipeline(): Promise<IPixelPipeline> {
      if (navigator.gpu) return new WebGPUPipeline();
      return new WebGL2Pipeline(); // Fallback
    }
    ```
