import basicShader from '../shaders/basic.wgsl?raw';

export class GPUPipeline {
    private device: GPUDevice | null = null;
    private _pipeline: GPUComputePipeline | null = null;

    async initialize() {
        if (!navigator.gpu) throw new Error("WebGPU not supported");

        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) throw new Error("No GPU adapter found");

        this.device = await adapter.requestDevice();
        console.log("WebGPU Device Initialized");

        await this.createPipeline();
    }

    private async createPipeline() {
        if (!this.device) return;

        const shaderModule = this.device.createShaderModule({
            code: basicShader,
        });

        this._pipeline = this.device.createComputePipeline({
            layout: 'auto',
            compute: {
                module: shaderModule,
                entryPoint: 'main',
            },
        });
    }

    getPipeline() {
        return this._pipeline;
    }
}
