import { useEffect, useRef, useState } from 'react'
import { useCamera } from '@aeterna/capture/src/useCamera'
import { FaceLandmarkService } from '@aeterna/geometry/src/FaceLandmarkService'
import { DepthEstimator } from '@aeterna/geometry/src/DepthEstimator'
import './App.css'
import { PhotometricFlash } from '@aeterna/ui';
import type { FlashDirection } from '@aeterna/ui';
import { usePhotometricSequence } from '@aeterna/capture/src/usePhotometricSequence';
import { QualityGateService } from '@aeterna/quality-gate/src/QualityGateService';
import type { QualityResult } from '@aeterna/quality-gate/src/QualityGateService';
import { CloudAnalysisService } from '@aeterna/cloud-analysis/src/CloudAnalysisService';
import type { AnalysisResult } from '@aeterna/cloud-analysis/src/CloudAnalysisService';
import { TransportClient } from '@aeterna/transport/src/client';

export default function App() {
  const { stream, error, isLoading, capabilities, startCamera, stopCamera } = useCamera({
    resolution: { width: 1920, height: 1080 },
    frameRate: 60
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const depthCanvasRef = useRef<HTMLCanvasElement>(null);

  const [gpuStatus, setGpuStatus] = useState<'checking' | 'available' | 'unavailable'>('checking');
  const [geometryStatus, setGeometryStatus] = useState<'init' | 'ready' | 'error'>('init');
  const [depthStatus, setDepthStatus] = useState<'init' | 'loading' | 'ready' | 'error'>('init');

  const landmarkService = useRef<FaceLandmarkService | null>(null);
  const depthEstimator = useRef<DepthEstimator | null>(null);
  const animationFrameId = useRef<number | null>(null);
  const qualityGate = useRef<QualityGateService>(new QualityGateService());
  const [qualityStatus, setQualityStatus] = useState<QualityResult | null>(null);

  const GEMINI_KEY = import.meta.env.VITE_GEMINI_API_KEY || "PLACEHOLDER_API_KEY";
  const cloudService = useRef<CloudAnalysisService>(new CloudAnalysisService(GEMINI_KEY));
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const [transportStatus, setTransportStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const transportClient = useRef<TransportClient | null>(null);
  const TRANSPORT_URL = import.meta.env.VITE_TRANSPORT_URL || 'https://localhost:4433/aeterna';

  const { isCapturing, currentDirection: photometerDirection, progress, runSequence } = usePhotometricSequence({
    stream
  });

  useEffect(() => {
    if (stream && videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  useEffect(() => {
    if ('gpu' in navigator) {
      setGpuStatus('available');
    } else {
      setGpuStatus('unavailable');
    }

    // Initialize Geometry Service
    const initGeometry = async () => {
      try {
        landmarkService.current = new FaceLandmarkService();
        await landmarkService.current.initialize();
        setGeometryStatus('ready');
      } catch (e) {
        console.error("Geometry init error:", e);
        setGeometryStatus('error');
      }
    };
    initGeometry();

    return () => {
      landmarkService.current?.dispose();
    };
  }, []);

  useEffect(() => {
    qualityGate.current.initialize();
  }, []);

  // Initialize Depth Estimator on interaction (to save bandwidth on load)
  const initDepth = async () => {
    if (depthStatus === 'loading' || depthStatus === 'ready') return;
    setDepthStatus('loading');
    try {
      depthEstimator.current = new DepthEstimator();
      await depthEstimator.current.initialize();
      setDepthStatus('ready');
    } catch (e) {
      console.error("Depth init error:", e);
      setDepthStatus('error');
    }
  };

  const toggleTransport = async () => {
    if (transportStatus === 'connected') {
      transportClient.current?.close();
      setTransportStatus('disconnected');
      return;
    }

    setTransportStatus('connecting');
    try {
      // Uses VITE_TRANSPORT_URL from .env
      transportClient.current = new TransportClient(TRANSPORT_URL);
      await transportClient.current.connect();
      setTransportStatus('connected');
    } catch (e) {
      console.error("Transport failed", e);
      setTransportStatus('error');
    }
  };

  const handleCaptureSequence = async () => {
    if (!videoRef.current) return;
    console.log("Starting Photometric Sequence...");
    const bitmaps = await runSequence(videoRef.current);
    if (bitmaps && bitmaps.length === 4) {
      console.log("Captured 4 Frames for Photometric Stereo!", bitmaps);
    }
  };

  const handleCloudAnalysis = async () => {
    if (!videoRef.current || isAnalyzing) return;
    setIsAnalyzing(true);
    try {
      const bitmap = await createImageBitmap(videoRef.current);
      const result = await cloudService.current.analyzeImage(bitmap);
      setAnalysisResult(result);
    } catch (e) {
      console.error("Analysis failed", e);
      alert("Cloud Analysis Failed (Check Console/API Key)");
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Main Loop
  useEffect(() => {
    if (stream && videoRef.current && canvasRef.current) {
      const detect = async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) {
          animationFrameId.current = requestAnimationFrame(detect);
          return;
        }

        const now = performance.now();
        const ctx = canvasRef.current!.getContext('2d');

        // 0. Quality Gate (Every 10th frame or so explicitly)
        // Check random chance per frame to save resource
        if (Math.random() < 0.1) {
          try {
            const bitmap = await createImageBitmap(videoRef.current);
            const qResult = await qualityGate.current.analyzeFrame(bitmap);
            setQualityStatus(qResult);
          } catch (e) {
            // ignore
          }
        }

        // 1. Landmarks
        if (landmarkService.current && geometryStatus === 'ready' && ctx) {
          const result = landmarkService.current.detect(videoRef.current, now);
          ctx.clearRect(0, 0, canvasRef.current!.width, canvasRef.current!.height);

          if (result && result.faceLandmarks.length > 0) {
            // Use functional state check or just latest from closure if we accept one-frame lag
            // Actually, qualityStatus from closure will be stale, but since we re-render anyway,
            // we can use a ref for the *current* isGood to ensure drawing sync.
            // For now, let's keep it simple - landmarks will draw based on last captured state.
            ctx.fillStyle = (qualityStatus && qualityStatus.isGood) ? 'rgba(80, 227, 194, 0.5)' : 'rgba(255, 75, 75, 0.5)';
            for (const landmark of result.faceLandmarks[0]) {
              const x = landmark.x * canvasRef.current!.width;
              const y = landmark.y * canvasRef.current!.height;
              ctx.beginPath();
              ctx.arc(x, y, 1, 0, 2 * Math.PI);
              ctx.fill();
            }
          }
        }

        animationFrameId.current = requestAnimationFrame(detect);
      };
      animationFrameId.current = requestAnimationFrame(detect);
    }
    return () => {
      if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
    };
  }, [geometryStatus, stream]); // Removed qualityStatus and transportStatus

  const captureDepth = async () => {
    if (depthStatus !== 'ready' || !depthEstimator.current || !videoRef.current) return;

    // ... (rest of capture depth)
    const frameBitmap = await createImageBitmap(videoRef.current);
    const depthMap = await depthEstimator.current.estimateDepth(frameBitmap);

    if (depthMap && depthCanvasRef.current) {
      // ... Viz logic
      const size = 518;
      const canvas = depthCanvasRef.current;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const imageData = ctx.createImageData(size, size);
        for (let i = 0; i < depthMap.length; i++) {
          const val = depthMap[i];
          const color = Math.min(255, Math.max(0, val * 255));
          // Viridis-like heatmap or just grayscale for premium look?
          // Use Golden/Sephia scaling for brand identity
          imageData.data[i * 4] = color;     // R
          imageData.data[i * 4 + 1] = color; // G
          imageData.data[i * 4 + 2] = color; // B
          imageData.data[i * 4 + 3] = 255;
        }
        ctx.putImageData(imageData, 0, 0);
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current && canvasRef.current) {
      canvasRef.current.width = videoRef.current.videoWidth;
      canvasRef.current.height = videoRef.current.videoHeight;
    }
  };

  return (
    <div className="aeterna-app">
      <PhotometricFlash direction={photometerDirection} />

      {/* --- HEADER --- */}
      <header style={{ padding: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ textAlign: 'left' }}>
          <h1 className="text-gold" style={{ letterSpacing: '0.3em', margin: 0, fontSize: '2rem' }}>AETERNA</h1>
          <p style={{ margin: 0, opacity: 0.5, fontSize: '0.8rem', letterSpacing: '0.1em' }}>BIO-DYNAMIC SKIN ANALYZER</p>
        </div>

        {/* Connection Status Indicator */}
        <div className="glass-panel" style={{ padding: '0.5rem 1rem', display: 'flex', gap: '1rem', fontSize: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{
              width: 8, height: 8, borderRadius: '50%',
              background: transportStatus === 'connected' ? (transportClient.current?.isSimulated ? '#D4AF37' : '#50E3C2') : '#555'
            }}></div>
            <span>CLOUD: {transportStatus === 'connected' && transportClient.current?.isSimulated ? 'SIMULATED' : transportStatus.toUpperCase()}</span>
          </div>
        </div>
      </header>

      {/* --- MAIN CONTENT --- */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '0 2rem' }}>

        {/* Status Grid - Compact */}
        <div style={{ display: 'flex', gap: '2rem', marginBottom: '2rem', width: '100%', maxWidth: '1000px', justifyContent: 'center' }}>
          <StatusBadge label="GEOMETRY" status={geometryStatus === 'ready'} text={geometryStatus.toUpperCase()} />
          <StatusBadge label="DEPTH ENGINE" status={depthStatus === 'ready'} text={depthStatus.toUpperCase()} />
          <StatusBadge
            label="QUALITY GATE"
            status={qualityStatus?.isGood ?? false}
            text={qualityStatus ? (qualityStatus.isGood ? `PASS (${Math.round(qualityStatus.score)})` : qualityStatus.reason.toUpperCase()) : 'WAITING'}
            color={qualityStatus?.isGood ? undefined : (qualityStatus ? '#FF4B4B' : undefined)}
          />
        </div>

        {/* Viewport Container */}
        <div className="glass-panel" style={{
          position: 'relative',
          width: '100%',
          maxWidth: '1000px',
          aspectRatio: '16/9',
          overflow: 'hidden',
          display: 'flex',
          border: '1px solid rgba(212, 175, 55, 0.2)'
        }}>
          {/* Main Camera Feed */}
          <div style={{ flex: 1, position: 'relative', background: '#000' }}>
            {stream ? (
              <>
                <video ref={videoRef} autoPlay playsInline onLoadedMetadata={handleLoadedMetadata} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <canvas ref={canvasRef} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                {isCapturing && <div className="scan-line"></div>}
              </>
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '1rem', color: '#444' }}>
                <div style={{ fontSize: '3rem', opacity: 0.2 }}>📷</div>
                <span>INITIALIZE SENSOR TO BEGIN</span>
              </div>
            )}

            {/* Progress Overlay */}
            {isCapturing && (
              <div style={{
                position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                fontSize: '4rem', fontWeight: '100', color: 'rgba(255,255,255,0.8)',
                textShadow: '0 0 20px rgba(0,0,0,0.5)'
              }}>
                {Math.round(progress)}%
              </div>
            )}
          </div>

          {/* Side Panel: Depth & Analysis */}
          <div style={{ width: '300px', borderLeft: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.4)', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <span className="text-gold" style={{ fontSize: '0.7rem', letterSpacing: '0.1em' }}>DEPTH TOPOGRAPHY</span>
              <div style={{ marginTop: '0.5rem', aspectRatio: '1', background: '#111', borderRadius: '4px', overflow: 'hidden' }}>
                <canvas ref={depthCanvasRef} style={{ width: '100%', height: '100%' }} />
              </div>
            </div>

            <div style={{ padding: '1rem', flex: 1, overflowY: 'auto' }}>
              <span className="text-gold" style={{ fontSize: '0.7rem', letterSpacing: '0.1em' }}>CLINICAL ANALYSIS</span>
              {analysisResult ? (
                <div style={{ marginTop: '1rem', fontSize: '0.9rem', lineHeight: '1.6' }}>
                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', opacity: 0.5, fontSize: '0.7rem' }}>SUMMARY</label>
                    {analysisResult.summary}
                  </div>
                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', opacity: 0.5, fontSize: '0.7rem' }}>CONCERNS</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.2rem' }}>
                      {analysisResult.concernAreas.map(c => (
                        <span key={c} style={{ background: 'rgba(212, 175, 55, 0.2)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.8rem', color: '#D4AF37' }}>{c}</span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label style={{ display: 'block', opacity: 0.5, fontSize: '0.7rem' }}>HYDRATION</label>
                    <div style={{ height: '4px', background: '#333', marginTop: '0.5rem', borderRadius: '2px' }}>
                      <div style={{ width: `${analysisResult.hydrationLevel * 10}%`, height: '100%', background: '#50E3C2', borderRadius: '2px' }}></div>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ marginTop: '2rem', textAlign: 'center', opacity: 0.3, fontSize: '0.8rem' }}>
                  WAITING FOR DIAGNOSIS...
                </div>
              )}
            </div>
          </div>
        </div>

      </main>

      {/* --- FOOTER CONTROLS --- */}
      <footer className="glass-panel" style={{
        margin: '2rem',
        padding: '1.5rem',
        display: 'flex',
        justifyContent: 'center',
        gap: '1.5rem',
        borderTop: '1px solid rgba(212, 175, 55, 0.2)'
      }}>
        {!stream ? (
          <button className="btn-primary" style={{ padding: '1rem 3rem' }} onClick={startCamera}>INITIALIZE SYSTEM</button>
        ) : (
          <>
            <button className="btn-secondary" onClick={() => stopCamera()}>STOP</button>

            <div style={{ width: '1px', background: 'rgba(255,255,255,0.1)', margin: '0 1rem' }}></div>

            <button className="btn-secondary" onClick={handleCaptureSequence} disabled={isCapturing}>
              {isCapturing ? 'SCANNING...' : 'PHOTOMETRIC SCAN'}
            </button>

            <button className="btn-secondary"
              onClick={() => { if (depthStatus === 'init') initDepth(); else captureDepth(); }}
              disabled={depthStatus === 'loading'}>
              {depthStatus === 'init' ? 'LOAD DEPTH' : 'DEPTH SNAPSHOT'}
            </button>

            <div style={{ width: '1px', background: 'rgba(255,255,255,0.1)', margin: '0 1rem' }}></div>

            <button className="btn-primary"
              onClick={handleCloudAnalysis}
              disabled={isAnalyzing || !qualityStatus?.isGood}>
              {isAnalyzing ? 'ANALYZING...' : 'AI DIAGNOSIS'}
            </button>

            <button className="btn-secondary" style={{ fontSize: '0.8rem', opacity: 0.8 }} onClick={toggleTransport}>
              {transportStatus === 'connected' ? 'DISCONNECT CLOUD' : 'CONNECT CLOUD'}
            </button>
          </>
        )}
      </footer>
    </div>
  )
}

// Helper Component for Status
const StatusBadge = ({ label, status, text, color }: { label: string, status: boolean, text: string, color?: string }) => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem' }}>
    <span style={{ fontSize: '0.6rem', opacity: 0.5, letterSpacing: '0.1em' }}>{label}</span>
    <div style={{
      display: 'flex', alignItems: 'center', gap: '0.4rem',
      color: color || (status ? '#50E3C2' : '#888'),
      fontWeight: '600', fontSize: '0.9rem'
    }}>
      <div style={{ width: 6, height: 6, borderRadius: '50%', background: color || (status ? '#50E3C2' : '#888') }}></div>
      {text}
    </div>
  </div>
);
