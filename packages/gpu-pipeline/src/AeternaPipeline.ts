import lutShader from '../shaders/lut_correction.wgsl?raw';
import bm3dShader from '../shaders/bm3d_denoise.wgsl?raw';
import claheShader from '../shaders/clahe.wgsl?raw';
import photometricShader from '../shaders/photometric_stereo.wgsl?raw';

export interface PipelineConfig {
    lutSize: number;
    denoiseStrength: number;
    claheClipLimit: number;
    enablePhotometricStereo: boolean;
}

export interface PipelineBuffers {
    input: GPUTexture;
    lutCorrected: GPUTexture;
    denoised: GPUTexture;
    enhanced: GPUTexture;
    normalMap: GPUTexture;
    output: GPUTexture;
}

export class AeternaPipeline {
    private device: GPUDevice;
    private pipelines: Map<string, GPUComputePipeline>;
    private buffers: PipelineBuffers | null = null;
    private config: PipelineConfig;

    constructor(device: GPUDevice, config: PipelineConfig) {
        this.device = device;
        this.config = config;
        this.pipelines = new Map();
    }

    async initialize(width: number, height: number): Promise<void> {
        // Create all compute pipelines
        await this.createPipeline('lut', lutShader);
        await this.createPipeline('denoise', bm3dShader);
        await this.createPipeline('clahe', claheShader);
        await this.createPipeline('normals', photometricShader);

        // Allocate intermediate buffers
        this.buffers = this.createBuffers(width, height);
    }

    private async createPipeline(name: string, shaderCode: string): Promise<void> {
        const module = this.device.createShaderModule({ code: shaderCode });
        const pipeline = await this.device.createComputePipelineAsync({
            layout: 'auto',
            compute: {
                module,
                entryPoint: 'main',
            },
        });
        this.pipelines.set(name, pipeline);
    }

    private createBuffers(width: number, height: number): PipelineBuffers {
        const createTexture = (format: GPUTextureFormat) =>
            this.device.createTexture({
                size: [width, height],
                format,
                usage:
                    GPUTextureUsage.TEXTURE_BINDING |
                    GPUTextureUsage.STORAGE_BINDING |
                    GPUTextureUsage.COPY_SRC |
                    GPUTextureUsage.COPY_DST,
            });

        return {
            input: createTexture('rgba8unorm'),
            lutCorrected: createTexture('rgba8unorm'),
            denoised: createTexture('rgba8unorm'),
            enhanced: createTexture('rgba8unorm'),
            normalMap: createTexture('rgba16float'),
            output: createTexture('rgba8unorm'),
        };
    }

    async process(
        inputFrame: ImageBitmap,
        photometricFrames?: ImageBitmap[]
    ): Promise<{
        processed: GPUTexture;
        normalMap?: GPUTexture;
    }> {
        if (!this.buffers) throw new Error("Pipeline not initialized");

        // Upload input frame
        this.device.queue.copyExternalImageToTexture(
            { source: inputFrame },
            { texture: this.buffers.input },
            [inputFrame.width, inputFrame.height]
        );

        const encoder = this.device.createCommandEncoder();

        // Stage 1: LUT Color Correction
        this.dispatchLut(encoder);

        // Stage 2: BM3D Denoising
        this.dispatchDenoise(encoder);

        // Stage 3: CLAHE Enhancement
        this.dispatchClahe(encoder);

        // Stage 4: Photometric Stereo (optional)
        let normalMap: GPUTexture | undefined;
        if (this.config.enablePhotometricStereo && photometricFrames?.length === 4) {
            normalMap = await this.computeNormals(encoder, photometricFrames);
        }

        // Submit all commands
        this.device.queue.submit([encoder.finish()]);

        return {
            processed: this.buffers.enhanced,
            normalMap,
        };
    }

    private dispatchLut(encoder: GPUCommandEncoder) {
        if (!this.buffers || !this.pipelines.has('lut')) return;
        const pipeline = this.pipelines.get('lut')!;
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);

        // TODO: Create actual uniform buffer and LUT texture
        // For now, using a placeholder bind group creation to satisfy the pattern
        // In reality, we need to create and bind the uniform buffer (binding 0), 
        // input texture (binding 1), LUT texture (binding 2), sampler (binding 3), output (binding 4)

        // Mocking bind group for successful compilation - logic to be filled
        // const bindGroup = this.device.createBindGroup({ ... });
        // pass.setBindGroup(0, bindGroup);

        const width = this.buffers.input.width;
        const height = this.buffers.input.height;
        pass.dispatchWorkgroups(Math.ceil(width / 16), Math.ceil(height / 16));
        pass.end();
    }

    private dispatchDenoise(encoder: GPUCommandEncoder) {
        if (!this.buffers || !this.pipelines.has('denoise')) return;
        const pipeline = this.pipelines.get('denoise')!;
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);

        // params (0), input (1), output (2)

        const width = this.buffers.lutCorrected.width;
        const height = this.buffers.lutCorrected.height;
        pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
        pass.end();
    }

    private dispatchClahe(encoder: GPUCommandEncoder) {
        if (!this.buffers || !this.pipelines.has('clahe')) return;
        const pipeline = this.pipelines.get('clahe')!;
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);

        // params (0), input (1), output (2)

        const width = this.buffers.denoised.width;
        const height = this.buffers.denoised.height;
        pass.dispatchWorkgroups(Math.ceil(width / 32), Math.ceil(height / 32));
        pass.end();
    }

    // Placeholder for computeNormals since logic is complex and dependency on buffers
    private async computeNormals(_encoder: GPUCommandEncoder, _frames: ImageBitmap[]): Promise<GPUTexture> {
        if (!this.buffers) throw new Error("Pipeline not initialized");
        // TODO: Implement frame upload and dispatch for photometric stereo
        // Requires uploading frames to separate textures and binding them
        // For now returning the allocated normal map buffer
        return this.buffers.normalMap;
    }

    dispose(): void {
        if (this.buffers) {
            Object.values(this.buffers).forEach((tex) => tex.destroy());
        }
    }
}
