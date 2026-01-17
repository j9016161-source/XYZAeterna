import * as ort from 'onnxruntime-web';

export class DepthEstimator {
    private session: ort.InferenceSession | null = null;

    // Model path should be hosted locally or CDN
    private _modelPath: string = 'https://huggingface.co/Xenova/depth-anything-small/resolve/main/onnx/model_quantized.onnx';

    async initialize(): Promise<void> {
        try {
            // Using WebGPU backend for ONNX if available, else WASM
            const _options: ort.InferenceSession.SessionOptions = {
                executionProviders: ['webgpu', 'wasm'],
            };

            // NOTE: Using the quantized model from Xenova/depth-anything-small
            // We use the "_modelPath" variable we defined earlier
            this.session = await ort.InferenceSession.create(this._modelPath, _options);
            console.log("DepthEstimator: Initialized with model", this._modelPath);

        } catch (e) {
            console.error("Failed to init Depth Estimator", e);
        }
    }

    async estimateDepth(input: ImageBitmap): Promise<Float32Array | null> {
        if (!this.session) {
            // Try to lazy load if not init
            await this.initialize();
            if (!this.session) return null;
        }

        try {
            // 1. Preprocess: Resize to 518x518 (DepthAnything standard) and Normalize
            const tensor = this.preprocess(input, 518, 518);

            // 2. Run Inference
            const feeds = { input_image: tensor }; // check model input name, usually 'image' or 'input'
            const results = await this.session.run(feeds);

            // 3. Extract output (usually 'depth' or 'logits')
            // key might vary, grabbing the first output for now
            const outputKey = this.session.outputNames[0];
            const outputTensor = results[outputKey];

            return outputTensor.data as Float32Array;

        } catch (e) {
            console.error("Depth inference failed:", e);
            return null;
        }
    }

    private preprocess(image: ImageBitmap, width: number, height: number): ort.Tensor {
        // resize using offscreen canvas
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error("Failed to get offscreen canvas context");

        ctx.drawImage(image, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height).data;

        // Create Float32 array for RGB planar data (NCHW: 1x3x518x518)
        const float32Data = new Float32Array(1 * 3 * width * height);

        // DepthAnything normalization (ImageNet mean/std)
        // mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225]
        const mean = [0.485, 0.456, 0.406];
        const std = [0.229, 0.224, 0.225];

        for (let i = 0; i < width * height; i++) {
            const r = imageData[i * 4] / 255.0;
            const g = imageData[i * 4 + 1] / 255.0;
            const b = imageData[i * 4 + 2] / 255.0;

            // R channel
            float32Data[i] = (r - mean[0]) / std[0]; // R
            // G channel
            float32Data[i + width * height] = (g - mean[1]) / std[1]; // G
            // B channel
            float32Data[i + 2 * width * height] = (b - mean[2]) / std[2]; // B
        }

        return new ort.Tensor('float32', float32Data, [1, 3, height, width]);
    }
}
