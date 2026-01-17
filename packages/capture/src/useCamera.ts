import { useState, useCallback, useEffect } from 'react';

export interface CameraState {
    stream: MediaStream | null;
    error: Error | null;
    isLoading: boolean;
    capabilities: MediaTrackCapabilities | null;
}

export interface CameraConfig {
    resolution?: { width: number; height: number }; // Default 4K: 3840x2160
    frameRate?: number; // Default 60
    facingMode?: 'user' | 'environment';
}

export const useCamera = (config: CameraConfig = {}) => {
    const [state, setState] = useState<CameraState>({
        stream: null,
        error: null,
        isLoading: false,
        capabilities: null,
    });

    const startCamera = useCallback(async () => {
        setState((prev: CameraState) => ({ ...prev, isLoading: true, error: null }));
        try {
            const constraints: MediaStreamConstraints = {
                video: {
                    width: { ideal: config.resolution?.width || 3840 },
                    height: { ideal: config.resolution?.height || 2160 },
                    frameRate: { ideal: config.frameRate || 60 },
                    facingMode: config.facingMode || 'user',
                },
                audio: false,
            };

            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            const track = stream.getVideoTracks()[0];
            const capabilities = track.getCapabilities();

            setState({
                stream,
                error: null,
                isLoading: false,
                capabilities,
            });
            return stream;
        } catch (err) {
            const error = err instanceof Error ? err : new Error('Failed to access camera');
            setState((prev: CameraState) => ({ ...prev, error, isLoading: false }));
            throw error;
        }
    }, [config.resolution?.width, config.resolution?.height, config.frameRate, config.facingMode]);

    const stopCamera = useCallback(() => {
        if (state.stream) {
            state.stream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
            setState((prev: CameraState) => ({ ...prev, stream: null, capabilities: null }));
        }
    }, [state.stream]);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            if (state.stream) {
                state.stream.getTracks().forEach((t: MediaStreamTrack) => t.stop());
            }
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return { ...state, startCamera, stopCamera };
};
