export const name = "gpu-pipeline";
// Placeholder for WebGPU context
export const initializeWebGPU = async () => {
    if (!navigator.gpu) {
        throw new Error("WebGPU not supported");
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error("No adapter found");
    }
    return await adapter.requestDevice();
};
