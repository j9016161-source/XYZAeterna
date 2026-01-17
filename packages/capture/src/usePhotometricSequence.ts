import { useState, useRef } from 'react';
import { FlashDirection } from '@aeterna/ui';

interface UsePhotometricSequenceProps {
    stream: MediaStream | null;
    onFrameCapture?: (direction: FlashDirection, bitmap: ImageBitmap) => void;
}

export const usePhotometricSequence = ({ stream, onFrameCapture }: UsePhotometricSequenceProps) => {
    const [isCapturing, setIsCapturing] = useState(false);
    const [currentDirection, setCurrentDirection] = useState<FlashDirection>('none');
    const [progress, setProgress] = useState(0);

    const trackRef = useRef<MediaStreamTrack | null>(null);

    // Helpers to lock/unlock exposure
    const lockExposure = async () => {
        if (!stream) return;
        const track = stream.getVideoTracks()[0];
        trackRef.current = track;

        const capabilities = track.getCapabilities();
        // @ts-ignore - TS doesn't fully know exposureMode yet in all envs
        if (capabilities.exposureMode) {
            try {
                // @ts-ignore
                await track.applyConstraints({ advanced: [{ exposureMode: 'manual', focusMode: 'manual' }] });
            } catch (e) {
                console.warn("Could not lock exposure/focus", e);
            }
        }
    };

    const unlockExposure = async () => {
        if (trackRef.current) {
            try {
                // @ts-ignore
                await trackRef.current.applyConstraints({ advanced: [{ exposureMode: 'continuous', focusMode: 'continuous' }] });
            } catch (e) {
                console.warn("Could not unlock exposure", e);
            }
        }
    };

    const runSequence = async (videoElement: HTMLVideoElement) => {
        if (!stream || isCapturing) return;

        setIsCapturing(true);
        setProgress(0);

        await lockExposure();

        const directions: FlashDirection[] = ['top', 'right', 'bottom', 'left'];
        const bitmaps: ImageBitmap[] = [];

        for (let i = 0; i < directions.length; i++) {
            const dir = directions[i];

            // 1. Set Light
            setCurrentDirection(dir);

            // 2. Wait for monitor to switch and camera to expose (critical delay)
            // Monitor refresh ~16ms, Camera integration ~30-50ms. Safety buffer: 150ms
            await new Promise(r => setTimeout(r, 200));

            // 3. Capture
            try {
                const bitmap = await createImageBitmap(videoElement); // Fastest way to grab current frame from <video>
                bitmaps.push(bitmap);
                if (onFrameCapture) onFrameCapture(dir, bitmap);
            } catch (e) {
                console.error("Frame capture failed", e);
            }

            setProgress(((i + 1) / directions.length) * 100);
        }

        // Reset
        setCurrentDirection('none');
        await unlockExposure();
        setIsCapturing(false);

        return bitmaps;
    };

    return {
        isCapturing,
        currentDirection,
        progress,
        runSequence
    };
};
