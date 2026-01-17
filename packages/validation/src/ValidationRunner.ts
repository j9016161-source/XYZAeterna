import { QualityGateService } from '@aeterna/quality-gate/src/QualityGateService';
import { DepthEstimator } from '@aeterna/geometry/src/DepthEstimator';

export interface TestResult {
    name: string;
    passed: boolean;
    durationMs: number;
    details?: string;
}

export class ValidationRunner {
    private results: TestResult[] = [];

    async runFullSuite(): Promise<TestResult[]> {
        this.results = [];
        console.log("Starting Aeterna Validation Suite...");

        await this.testQualityGate();
        await this.testDepthEstimator();

        // Add more tests here (e.g., GPU Pipeline if we can mock canvas)

        return this.results;
    }

    private async testQualityGate() {
        const start = performance.now();
        let passed = false;
        let details = "";

        try {
            const service = new QualityGateService();
            await service.initialize();

            // Create dummy bitmap (black)
            const canvas = new OffscreenCanvas(100, 100);
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.fillStyle = 'black';
                ctx.fillRect(0, 0, 100, 100);
                const bitmap = canvas.transferToImageBitmap();

                const result = await service.analyzeFrame(bitmap);
                // Black image should fail quality check (Too Dark)
                if (result.isGood === false && result.reason === "Too Dark") {
                    passed = true;
                } else {
                    details = `Expected rejection, got ${JSON.stringify(result)}`;
                }
            }
        } catch (e) {
            details = `Exception: ${e}`;
        }

        this.results.push({
            name: "Agent 4: Quality Gate (Black Frame Rejection)",
            passed,
            durationMs: performance.now() - start,
            details
        });
    }

    private async testDepthEstimator() {
        const start = performance.now();
        let passed = false;
        let details = "";

        try {
            const service = new DepthEstimator();
            await service.initialize();

            // If initialization works, we consider it a pass for now (inference requires model download)
            if (service) passed = true;

            // To test inference, we'd need to mock the download or endure the network hit
            // skip for now in harness

        } catch (e) {
            details = `Exception: ${e}`;
        }

        this.results.push({
            name: "Agent 3: Depth Estimator Initialization",
            passed,
            durationMs: performance.now() - start,
            details
        });
    }
}
