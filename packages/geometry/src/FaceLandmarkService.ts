import { FilesetResolver, FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';

export interface FaceMeshConfig {
    maxFaces?: number;
    refineLandmarks?: boolean; // Iris/Lips
    runningMode?: 'IMAGE' | 'VIDEO';
}

export class FaceLandmarkService {
    private landmarker: FaceLandmarker | null = null;
    private isInitialized = false;

    constructor(private config: FaceMeshConfig = { maxFaces: 1, refineLandmarks: true, runningMode: 'VIDEO' }) { }

    async initialize(): Promise<void> {
        if (this.isInitialized) return;

        try {
            const vision = await FilesetResolver.forVisionTasks(
                "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9/wasm"
            );

            this.landmarker = await FaceLandmarker.createFromOptions(vision, {
                baseOptions: {
                    modelAssetPath: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
                    delegate: "GPU"
                },
                outputFaceBlendshapes: false,
                outputFacialTransformationMatrixes: false,
                runningMode: this.config.runningMode,
                numFaces: this.config.maxFaces,
                minFaceDetectionConfidence: 0.5,
                minFacePresenceConfidence: 0.5,
                minTrackingConfidence: 0.5
            });

            this.isInitialized = true;
            console.log("FaceLandmarker initialized successfully");
        } catch (error) {
            console.error("Failed to initialize FaceLandmarker:", error);
            throw error;
        }
    }

    detect(element: HTMLVideoElement | HTMLImageElement, timestamp: number): FaceLandmarkerResult | null {
        if (!this.landmarker) return null;

        try {
            if (this.config.runningMode === 'VIDEO') {
                return this.landmarker.detectForVideo(element, timestamp);
            } else {
                return this.landmarker.detect(element);
            }
        } catch (e) {
            console.warn("Face detection dropped frame:", e);
            return null;
        }
    }

    dispose() {
        this.landmarker?.close();
        this.landmarker = null;
        this.isInitialized = false;
    }
}
