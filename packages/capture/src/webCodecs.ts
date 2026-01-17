export interface AeternaVideoConfig {
    width: number;
    height: number;
    fps: number;
    bitrate: number;
}

export class VideoProcessor {
    private encoder: VideoEncoder | null = null;
    private config: AeternaVideoConfig;

    constructor(config: AeternaVideoConfig) {
        this.config = config;
    }

    async initialize() {
        if (!('VideoEncoder' in window)) {
            throw new Error('WebCodecs not supported');
        }

        this.encoder = new VideoEncoder({
            output: (chunk, metadata) => {
                this.handleEncodedChunk(chunk, metadata);
            },
            error: (e) => {
                console.error('VideoEncoder error:', e);
            },
        });

        const config: VideoEncoderConfig = {
            codec: 'vp8',
            width: this.config.width,
            height: this.config.height,
            bitrate: this.config.bitrate,
            framerate: this.config.fps,
        };

        this.encoder.configure(config);
        console.log('VideoEncoder initialized');
    }

    private handleEncodedChunk(chunk: EncodedVideoChunk, _metadata: EncodedVideoChunkMetadata | undefined) {
        // TODO: Send to WebTransport or processing buffer
        console.log(`Encoded chunk: ${chunk.byteLength} bytes`);
    }

    processFrame(frame: VideoFrame) {
        if (!this.encoder || this.encoder.state !== 'configured') return;

        // Keyframe every 60 frames (1s at 60fps)
        const keyFrame = frame.timestamp % (1000 * 1000) === 0;
        this.encoder.encode(frame, { keyFrame });
        frame.close();
    }
}
