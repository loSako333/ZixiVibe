import React, { useState, useRef, useEffect } from 'react';
import { Camera, View, RefreshCw, Upload, Type, Image as ImageIcon, Sparkles, AlertCircle } from 'lucide-react';

interface CameraViewProps {
  onCapture: (dataUrl: string) => void;
  isViewOnlyMode: boolean;
  onSetViewOnlyMode: (mode: boolean) => void;
}

const FONTS_PRESETS = [
  { name: 'Clásico', class: 'font-sans' },
  { name: 'Tech Mono', class: 'font-mono' },
  { name: 'Futurista', class: 'font-space' },
  { name: 'Editorial', class: 'font-serif-cormorant italic' },
  { name: 'Cartel', class: 'font-bebas tracking-wider' },
  { name: 'Escrito', class: 'font-caveat font-bold' },
  { name: 'Brutal', class: 'font-syne' },
  { name: 'Sofisticado', class: 'font-playfair font-bold' },
  { name: 'Retro Script', class: 'font-pacifico' },
  { name: 'Graffiti', class: 'font-marker' },
  { name: 'Retro Pixel', class: 'font-pixel text-[10px]' }
];

export default function CameraView({
  onCapture,
  isViewOnlyMode,
  onSetViewOnlyMode
}: CameraViewProps) {
  const [hasCamera, setHasCamera] = useState<boolean>(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState<number>(0);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [loading, setLoading] = useState<boolean>(true);
  
  // Cameraless sub-modes: 'upload' or 'text'
  const [cameraLessTab, setCameraLessTab] = useState<'upload' | 'text'>('upload');
  const [textInput, setTextInput] = useState<string>('');
  const [selectedFont, setSelectedFont] = useState<string>('font-sans');
  const [dragging, setDragging] = useState<boolean>(false);

  // Crop states
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [cropScale, setCropScale] = useState<number>(1);
  const [cropOffset, setCropOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Sizing and manual placement drag states
  const [textSize, setTextSize] = useState<number>(32);
  const [textPos, setTextPos] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [isDraggingText, setIsDraggingText] = useState<boolean>(false);
  
  // Advanced text overlay settings for Text-only posts
  const [textRotation, setTextRotation] = useState<number>(0);
  const [textBg, setTextBg] = useState<string>('none');
  const [textRounding, setTextRounding] = useState<number>(16);
  const [textBorder, setTextBorder] = useState<string>('none');
  const [textGlow, setTextGlow] = useState<string>('none');
  
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isMockStream, setIsMockStream] = useState<boolean>(false);
  const mockCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const startMockStream = (): MediaStream | null => {
    console.log("Iniciando simulación de previsualización de cámara...");
    setIsMockStream(true);
    setHasCamera(true);
    setCameraError(null);

    // Create canvas
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 640;
    mockCanvasRef.current = canvas;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    let frame = 0;
    const draw = () => {
      if (!mockCanvasRef.current) return;
      frame++;
      
      // Clear
      ctx.fillStyle = '#050505';
      ctx.fillRect(0, 0, 640, 640);

      // Aesthetic background particles / stars
      ctx.fillStyle = 'rgba(0, 255, 0, 0.15)';
      for (let i = 0; i < 20; i++) {
        const x = (Math.sin(frame * 0.01 + i * 10) + 1) * 320;
        const y = (Math.cos(frame * 0.01 + i * 20) + 1) * 320;
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 1. Grid
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1;
      const gridSize = 40;
      const offset = (frame * 0.5) % gridSize;
      for (let x = offset; x < 640; x += gridSize) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 640); ctx.stroke();
      }
      for (let y = offset; y < 640; y += gridSize) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(640, y); ctx.stroke();
      }

      // Draw stylized elements based on camera mode (Frontal vs Trasera)
      if (facingMode === 'user') {
        // FRONT CAMERA: Stylized silhouette
        ctx.strokeStyle = 'rgba(0, 255, 0, 0.35)';
        ctx.lineWidth = 2;
        
        // Head
        ctx.beginPath();
        ctx.arc(320, 260, 60, 0, Math.PI * 2);
        ctx.stroke();

        // Shoulders
        ctx.beginPath();
        ctx.moveTo(220, 440);
        ctx.bezierCurveTo(220, 370, 420, 370, 420, 440);
        ctx.stroke();

        // Eyes (blinking)
        const blink = frame % 120 > 115;
        ctx.fillStyle = 'rgba(0, 255, 0, 0.5)';
        if (!blink) {
          ctx.beginPath(); ctx.arc(300, 255, 4, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(340, 255, 4, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.beginPath(); ctx.moveTo(295, 255); ctx.lineTo(305, 255); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(335, 255); ctx.lineTo(345, 255); ctx.stroke();
        }
      } else {
        // BACK CAMERA: Stylized scenery (pyramids)
        ctx.strokeStyle = 'rgba(0, 255, 0, 0.35)';
        ctx.lineWidth = 2;

        // Pyramid 1
        ctx.beginPath();
        ctx.moveTo(140, 420); ctx.lineTo(260, 240); ctx.lineTo(380, 420);
        ctx.closePath(); ctx.stroke();

        // Pyramid 2
        ctx.beginPath();
        ctx.moveTo(280, 420); ctx.lineTo(380, 270); ctx.lineTo(480, 420);
        ctx.closePath(); ctx.stroke();

        // Sun in back
        ctx.beginPath();
        ctx.arc(320, 210, 40, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(0, 255, 0, 0.2)';
        ctx.stroke();
      }

      // Corner focus brackets
      ctx.strokeStyle = '#00FF00';
      ctx.lineWidth = 3;
      // Top-Left
      ctx.beginPath(); ctx.moveTo(40, 80); ctx.lineTo(40, 40); ctx.lineTo(80, 40); ctx.stroke();
      // Top-Right
      ctx.beginPath(); ctx.moveTo(600, 80); ctx.lineTo(600, 40); ctx.lineTo(560, 40); ctx.stroke();
      // Bottom-Left
      ctx.beginPath(); ctx.moveTo(40, 560); ctx.lineTo(40, 600); ctx.lineTo(80, 600); ctx.stroke();
      // Bottom-Right
      ctx.beginPath(); ctx.moveTo(600, 560); ctx.lineTo(600, 600); ctx.lineTo(560, 600); ctx.stroke();

      // Holographic scan line
      const scanY = 40 + (Math.sin(frame * 0.02) + 1) * 280;
      ctx.fillStyle = 'rgba(0, 255, 0, 0.08)';
      ctx.fillRect(40, scanY, 560, 6);
      ctx.fillStyle = '#00FF00';
      ctx.fillRect(40, scanY + 2, 560, 1.5);

      // Status labels
      ctx.fillStyle = '#00FF00';
      ctx.font = '900 18px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ZIXIVIBE LIVE SIMULATOR', 320, 120);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px "JetBrains Mono", monospace';
      ctx.fillText(`CÁMARA: ${facingMode === 'user' ? 'FRONTAL (SELFIE)' : 'TRASERA (ENTORNO)'}`, 320, 150);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText('[ EN PREVISUALIZACIÓN DE AI STUDIO ]', 320, 175);

      // Realtime clock
      ctx.fillStyle = '#00FF00';
      ctx.font = 'bold 12px "JetBrains Mono", monospace';
      const now = new Date();
      const timeStr = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0').slice(0, 2);
      ctx.fillText(`● REC ${timeStr}`, 320, 480);

      // Red recording dot blinking
      ctx.beginPath();
      ctx.arc(240, 476, 5, 0, Math.PI * 2);
      ctx.fillStyle = frame % 30 < 15 ? '#ff3b30' : 'rgba(255, 59, 48, 0.2)';
      ctx.fill();

      // Bottom instruction
      ctx.fillStyle = 'rgba(0, 255, 0, 0.8)';
      ctx.font = '900 11px "Space Grotesk", sans-serif';
      ctx.fillText('¡TOMA TU FOTO ESPONTÁNEA AHORA!', 320, 520);

      animationFrameRef.current = requestAnimationFrame(draw);
    };

    draw();

    try {
      const mockStream = (canvas as any).captureStream(30) as MediaStream;
      return mockStream;
    } catch (e) {
      console.error("No se pudo capturar el stream del canvas de simulación:", e);
      return null;
    }
  };

  useEffect(() => {
    if (isViewOnlyMode) {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
        setStream(null);
      }
      return;
    }

    let mounted = true;

    const startCamera = async () => {
      setLoading(true);
      setCameraError(null);
      setIsMockStream(false);

      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      
      // Release any previous stream & tracks (essential for iOS Safari)
      if (stream) {
        stream.getTracks().forEach(track => {
          try {
            track.stop();
          } catch (e) {
            console.warn("Error stopping track:", e);
          }
        });
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }

      // Check navigator support first
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const simulatedStream = startMockStream();
        if (simulatedStream) {
          setStream(simulatedStream);
          setHasCamera(true);
          setCameraError("Navegador no soporta cámara física. Modo simulación activo.");
          if (videoRef.current) {
            videoRef.current.srcObject = simulatedStream;
            videoRef.current.play().catch(e => console.warn('Autoplay failed:', e));
          }
        } else {
          setHasCamera(false);
          setCameraError("Tu navegador o dispositivo no admite el acceso a la cámara. Abre la app en Chrome o Safari real.");
        }
        setLoading(false);
        return;
      }

      // Order of constraints:
      // If facingMode is 'environment' (back camera):
      // First try: { facingMode: { exact: 'environment' } } with high quality
      // Second try: { facingMode: { exact: 'environment' } } standard
      // Third try: { facingMode: 'environment' }
      // Else (front camera):
      // First try: { facingMode: { exact: 'user' } } with high quality
      // Second try: { facingMode: { exact: 'user' } } standard
      // Third try: { facingMode: 'user' }
      // Fallback: true
      const constraintProfiles = [];

      if (facingMode === 'environment') {
        constraintProfiles.push({
          video: {
            facingMode: { exact: 'environment' },
            width: { ideal: 1080 },
            height: { ideal: 1080 }
          },
          audio: false
        });
        constraintProfiles.push({
          video: {
            facingMode: { exact: 'environment' }
          },
          audio: false
        });
        constraintProfiles.push({
          video: {
            facingMode: 'environment'
          },
          audio: false
        });
      } else {
        constraintProfiles.push({
          video: {
            facingMode: { exact: 'user' },
            width: { ideal: 1080 },
            height: { ideal: 1080 }
          },
          audio: false
        });
        constraintProfiles.push({
          video: {
            facingMode: { exact: 'user' }
          },
          audio: false
        });
        constraintProfiles.push({
          video: {
            facingMode: 'user'
          },
          audio: false
        });
      }

      // Final loose fallbacks
      constraintProfiles.push({
        video: {
          facingMode: { ideal: facingMode }
        },
        audio: false
      });
      constraintProfiles.push({
        video: true,
        audio: false
      });

      let mediaStream: MediaStream | null = null;
      let lastErr: any = null;

      for (const profile of constraintProfiles) {
        try {
          console.log(`Intentando conectar cámara (${facingMode}) con perfil:`, profile);
          mediaStream = await navigator.mediaDevices.getUserMedia(profile);
          if (mediaStream) {
            console.log("Cámara conectada exitosamente con perfil:", profile);
            break;
          }
        } catch (e: any) {
          console.warn(`Falló perfil de cámara:`, e);
          lastErr = e;
        }
      }

      if (!mounted) {
        if (mediaStream) {
          mediaStream.getTracks().forEach(track => track.stop());
        }
        return;
      }

      if (mediaStream) {
        setStream(mediaStream);
        setHasCamera(true);
        setCameraError(null);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play().catch(e => console.warn('Video play catch:', e));
          };
          // Extra explicit play trigger for iOS WebKit/Safari
          videoRef.current.play().catch(e => {
            console.warn('Autoplay failed or blocked on startCamera:', e);
          });
        }
      } else {
        console.warn("Todos los perfiles de cámara fallaron (usando simulación de cámara):", lastErr);
        let friendlyMsg = "No se pudo acceder a la cámara de hardware.";
        if (lastErr) {
          if (lastErr.name === 'NotAllowedError' || lastErr.name === 'PermissionDeniedError') {
            friendlyMsg = "Permiso de cámara denegado. Por favor, concede permisos en tu navegador/dispositivo.";
          } else if (lastErr.name === 'NotFoundError' || lastErr.name === 'DevicesNotFoundError') {
            friendlyMsg = "No se detectó ninguna cámara física en este dispositivo.";
          } else if (lastErr.name === 'NotReadableError' || lastErr.name === 'TrackStartError') {
            friendlyMsg = "La cámara está ocupada por otra aplicación. Por favor, ciérrala e inténtalo de nuevo.";
          } else {
            friendlyMsg = `Error de cámara: ${lastErr.name || lastErr.message || 'No disponible'}.`;
          }
        }
        
        const simulatedStream = startMockStream();
        if (simulatedStream) {
          setStream(simulatedStream);
          setHasCamera(true);
          setCameraError("El navegador bloqueó la cámara física. Modo simulación activo.");
          if (videoRef.current) {
            videoRef.current.srcObject = simulatedStream;
            videoRef.current.play().catch(e => console.warn('Autoplay failed on mock:', e));
          }
        } else {
          setHasCamera(false);
          setCameraError(friendlyMsg);
        }
      }
      setLoading(false);
    };

    startCamera();

    return () => {
      mounted = false;
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [facingMode, isViewOnlyMode, retryCount]);

  const toggleCameraFacing = () => {
    setFacingMode(prev => (prev === 'user' ? 'environment' : 'user'));
  };

  const handleCapturePhoto = () => {
    if (videoRef.current) {
      const canvas = document.createElement('canvas');
      const size = Math.min(videoRef.current.videoWidth, videoRef.current.videoHeight) || 640;
      canvas.width = 640;
      canvas.height = 640;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const video = videoRef.current;
        const sx = (video.videoWidth - size) / 2;
        const sy = (video.videoHeight - size) / 2;
        
        ctx.drawImage(video, sx, sy, size, size, 0, 0, 640, 640);
        
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        onCapture(dataUrl);
      }
    }
  };

  // ----------------------------------------------------
  // CAMERA-LESS CONTROLS
  // ----------------------------------------------------
  
  // File upload processing (reads and launches crop modal)
  const processUploadedFile = (file: File) => {
    if (!file || !file.type.startsWith('image/')) {
      alert('Por favor, selecciona un archivo de imagen válido.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result) {
        setCropImageSrc(e.target.result as string);
        setCropScale(1);
        setCropOffset({ x: 0, y: 0 });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCropDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const isTouch = 'touches' in e;
    const startX = isTouch ? e.touches[0].clientX : e.clientX;
    const startY = isTouch ? e.touches[0].clientY : e.clientY;
    const initOffsetX = cropOffset.x;
    const initOffsetY = cropOffset.y;

    const handleMove = (moveX: number, moveY: number) => {
      const dx = moveX - startX;
      const dy = moveY - startY;
      setCropOffset({
        x: initOffsetX + dx,
        y: initOffsetY + dy
      });
    };

    const onMove = (moveEvent: MouseEvent | TouchEvent) => {
      const currentX = 'touches' in moveEvent ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const currentY = 'touches' in moveEvent ? moveEvent.touches[0].clientY : moveEvent.clientY;
      handleMove(currentX, currentY);
    };

    const onEnd = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
  };

  const handleExecuteCrop = () => {
    if (!cropImageSrc) return;
    
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 640;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Clear with black
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 640, 640);
        
        // Covering size math
        let renderW = 320;
        let renderH = 320;
        if (img.width > img.height) {
          renderW = 320 * (img.width / img.height);
        } else {
          renderH = 320 * (img.height / img.width);
        }
        
        const initX = (320 - renderW) / 2;
        const initY = (320 - renderH) / 2;
        
        ctx.save();
        // Scale everything by 2 (viewport is 320, canvas is 640)
        ctx.scale(2, 2);
        
        // Center zoom translation around center of viewport (160, 160)
        ctx.translate(160, 160);
        ctx.scale(cropScale, cropScale);
        ctx.translate(-160 + cropOffset.x, -160 + cropOffset.y);
        
        ctx.drawImage(img, initX, initY, renderW, renderH);
        ctx.restore();
        
        const croppedUrl = canvas.toDataURL('image/jpeg', 0.85);
        onCapture(croppedUrl);
        setCropImageSrc(null); // Close cropper modal
      }
    };
    img.src = cropImageSrc;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processUploadedFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processUploadedFile(file);
    }
  };

  const handleDragStart = (clientX: number, clientY: number, rect: DOMRect) => {
    setIsDraggingText(true);
    
    const handleMove = (moveX: number, moveY: number) => {
      const xPercent = Math.max(5, Math.min(95, ((moveX - rect.left) / rect.width) * 100));
      const yPercent = Math.max(5, Math.min(95, ((moveY - rect.top) / rect.height) * 100));
      setTextPos({ x: Math.round(xPercent), y: Math.round(yPercent) });
    };

    const onMouseMove = (e: MouseEvent) => {
      handleMove(e.clientX, e.clientY);
    };

    const onMouseUp = () => {
      setIsDraggingText(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const card = document.getElementById('text-card-preview');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    handleDragStart(e.clientX, e.clientY, rect);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const card = document.getElementById('text-card-preview');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const touch = e.touches[0];
    setIsDraggingText(true);

    const onTouchMove = (moveEvent: TouchEvent) => {
      const moveTouch = moveEvent.touches[0];
      const xPercent = Math.max(5, Math.min(95, ((moveTouch.clientX - rect.left) / rect.width) * 100));
      const yPercent = Math.max(5, Math.min(95, ((moveTouch.clientY - rect.top) / rect.height) * 100));
      setTextPos({ x: Math.round(xPercent), y: Math.round(yPercent) });
    };

    const onTouchEnd = () => {
      setIsDraggingText(false);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };

    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('touchend', onTouchEnd);
  };

  // Helper to draw rounded rectangle in canvas
  const drawCanvasRoundedRect = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) => {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  };

  // Generate black background image with centered, fully-styled text
  const handlePublishTextOnly = () => {
    if (!textInput.trim()) return;

    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');
    
    if (ctx) {
      // Solid black background
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 640, 640);

      const canvasFontSize = textSize * 1.6;

      // Font Family Mapping
      let fontFam = 'system-ui, sans-serif';
      if (selectedFont.includes('font-mono')) fontFam = '"JetBrains Mono", monospace';
      else if (selectedFont.includes('font-space')) fontFam = '"Space Grotesk", sans-serif';
      else if (selectedFont.includes('font-serif-cormorant')) fontFam = '"Cormorant Garamond", Georgia, serif';
      else if (selectedFont.includes('font-bebas')) fontFam = '"Bebas Neue", Arial, sans-serif';
      else if (selectedFont.includes('font-caveat')) fontFam = '"Caveat", cursive';
      else if (selectedFont.includes('font-syne')) fontFam = '"Syne", sans-serif';
      else if (selectedFont.includes('font-playfair')) fontFam = '"Playfair Display", Georgia, serif';
      else if (selectedFont.includes('font-pacifico')) fontFam = '"Pacifico", cursive';
      else if (selectedFont.includes('font-marker')) fontFam = '"Permanent Marker", cursive';
      else if (selectedFont.includes('font-pixel')) fontFam = '"Press Start 2P", monospace';

      const isItalic = selectedFont.includes('italic') ? 'italic ' : '';
      const isBold = selectedFont.includes('bebas') || selectedFont.includes('syne') || selectedFont.includes('bold') ? '900' : 'bold';
      
      ctx.font = `${isItalic}${isBold} ${canvasFontSize}px ${fontFam}`;

      const canvasX = (textPos.x / 100) * 640;
      const canvasY = (textPos.y / 100) * 640;

      // Wrap text
      const words = textInput.split(' ');
      const lines: string[] = [];
      let currentLine = '';
      const maxWidth = 480;

      for (let i = 0; i < words.length; i++) {
        const testLine = currentLine ? currentLine + ' ' + words[i] : words[i];
        const metrics = ctx.measureText(testLine);
        if (metrics.width > maxWidth && i > 0) {
          lines.push(currentLine);
          currentLine = words[i];
        } else {
          currentLine = testLine;
        }
      }
      lines.push(currentLine);

      const lineHeight = canvasFontSize * 1.35;
      const totalHeight = lines.length * lineHeight;

      ctx.save();
      // Translate to character origin for rotation
      ctx.translate(canvasX, canvasY);
      ctx.rotate((textRotation * Math.PI) / 180);

      // Draw background pill/card if needed
      if (textBg !== 'none') {
        let maxLineWidth = 0;
        lines.forEach(l => {
          const w = ctx.measureText(l).width;
          if (w > maxLineWidth) maxLineWidth = w;
        });

        const paddingX = 30;
        const paddingY = 20;
        const rectW = maxLineWidth + paddingX * 2;
        const rectH = totalHeight + paddingY * 2;
        const rx = -rectW / 2;
        const ry = -rectH / 2;

        ctx.save();
        
        // Glow effect
        if (textGlow !== 'none') {
          ctx.shadowBlur = 20;
          ctx.shadowColor = textGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : textGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)';
        }

        // Fill background
        if (textBg === 'dark') {
          ctx.fillStyle = 'rgba(10, 10, 10, 0.85)';
        } else if (textBg === 'light') {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
        } else if (textBg === 'green') {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.9)';
        } else if (textBg === 'translucent') {
          ctx.fillStyle = 'rgba(30, 30, 30, 0.5)';
        }
        
        drawCanvasRoundedRect(ctx, rx, ry, rectW, rectH, textRounding * 1.6);
        ctx.fill();

        // Border
        if (textBorder && textBorder !== 'none') {
          ctx.lineWidth = 3;
          ctx.shadowBlur = 0; // Disable shadow on border line itself
          if (textBorder === 'neon' || textBg === 'green') {
            ctx.strokeStyle = '#00FF00';
          } else if (textBorder === 'white') {
            ctx.strokeStyle = '#FFFFFF';
          } else if (textBorder === 'red') {
            ctx.strokeStyle = '#FF3B30';
          } else if (textBorder === 'solid') {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
          } else if (textBorder === 'dashed') {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.setLineDash([10, 10]);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw text characters
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      
      // Text Color
      if (textBg === 'light') {
        ctx.fillStyle = '#000000';
      } else if (textBg === 'green') {
        ctx.fillStyle = '#00FF00';
      } else {
        ctx.fillStyle = '#FFFFFF';
      }

      // Text Glow
      if (textGlow !== 'none' && textBg === 'none') {
        ctx.shadowBlur = 12;
        ctx.shadowColor = textGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : textGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)';
      }

      let startY = -(totalHeight / 2) + (lineHeight / 2);
      lines.forEach((line) => {
        ctx.fillText(line, 0, startY);
        startY += lineHeight;
      });

      ctx.restore();

      const textDataUrl = canvas.toDataURL('image/jpeg', 0.85);
      onCapture(textDataUrl);
    }
  };

  return (
    <div id="camera_view_container" className="flex-1 flex flex-col justify-start px-4 pt-4 pb-32 md:pb-12 w-full font-sans max-w-lg mx-auto overflow-y-auto max-h-full h-full scrollbar-thin">
      
      {/* Top Banner Status with manual switch */}
      <div className="flex justify-between items-center px-2 py-1 mb-3 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className={`w-2 h-2 rounded-full ${isViewOnlyMode ? 'bg-amber-500' : 'bg-[#00FF00] animate-pulse'}`} />
          <span className="font-mono text-[10px] uppercase tracking-widest text-neutral-400">
            {isViewOnlyMode ? 'Modo sin cámara' : 'CÁMARA ACTIVA'}
          </span>
        </div>
        
        {/* Toggle camera/camera-less mode manually */}
        <button
          onClick={() => onSetViewOnlyMode(!isViewOnlyMode)}
          className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-white rounded-xl text-[9px] font-mono uppercase tracking-wider transition-all flex items-center gap-1 shadow-md"
        >
          {isViewOnlyMode ? <Camera size={11} /> : <View size={11} />}
          {isViewOnlyMode ? 'Usar Cámara' : 'Modo Sin Cámara'}
        </button>
      </div>

      {/* Main Square view stage */}
      <div className="w-full flex-1 flex flex-col items-center justify-start min-h-0">
        {isViewOnlyMode ? (
          
          /* CAMERA-LESS INTERACTIVE WORKSPACE */
          <div className="w-full max-w-md flex flex-col gap-4">
            
            {/* Tabs selector */}
            <div className="grid grid-cols-2 p-1.5 bg-neutral-950 rounded-2xl border border-neutral-900 shrink-0 shadow-lg">
              <button
                onClick={() => setCameraLessTab('upload')}
                className={`py-2 rounded-xl text-[10px] uppercase font-black tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                  cameraLessTab === 'upload' ? 'bg-white text-black' : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                <ImageIcon size={12} />
                Subir Imagen
              </button>
              <button
                onClick={() => setCameraLessTab('text')}
                className={`py-2 rounded-xl text-[10px] uppercase font-black tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                  cameraLessTab === 'text' ? 'bg-white text-black' : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                <Type size={12} />
                Sólo Texto
              </button>
            </div>

            {cameraLessTab === 'upload' ? (
              /* UPLOAD WORKSPACE */
              <div 
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`w-full aspect-square rounded-[40px] border-4 border-dashed cursor-pointer flex flex-col items-center justify-center p-8 text-center transition-all duration-300 shadow-xl ${
                  dragging 
                    ? 'border-[#00FF00] bg-[#00FF00]/5 scale-[0.98]' 
                    : 'border-neutral-850 bg-neutral-950 hover:bg-neutral-900/50 hover:border-neutral-700'
                }`}
              >
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  accept="image/*" 
                  onChange={handleFileChange} 
                  className="hidden" 
                />
                
                <div className="w-14 h-14 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center mb-4 text-neutral-400 shadow-md">
                  <Upload size={24} />
                </div>
                <h4 className="text-sm font-black text-white uppercase tracking-wider mb-1">Arrastra o selecciona</h4>
                <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest max-w-[200px]">Cualquier foto de tu galería se recortará a formato 1:1</p>
              </div>
            ) : (
              /* SOLID BLACK TEXT GENERATOR */
              <div className="flex flex-col gap-4">
                {/* 1:1 Black Card Preview */}
                <div 
                  id="text-card-preview"
                  className="w-full aspect-square rounded-[40px] border-4 border-neutral-800 bg-black flex items-center justify-center p-8 relative overflow-hidden shadow-2xl select-none"
                >
                  {textInput.trim() ? (
                    <div
                      onMouseDown={handleMouseDown}
                      onTouchStart={handleTouchStart}
                      style={{
                        position: 'absolute',
                        left: `${textPos.x}%`,
                        top: `${textPos.y}%`,
                        transform: `translate(-50%, -50%) rotate(${textRotation}deg)`,
                        fontSize: `${textSize}px`,
                        cursor: 'move',
                        userSelect: 'none',
                        touchAction: 'none',
                        borderRadius: `${textRounding}px`,
                        border: textBorder === 'neon' ? '2px solid #00FF00' 
                          : textBorder === 'white' ? '2px solid #FFFFFF' 
                          : textBorder === 'solid' ? '2px solid rgba(255, 255, 255, 0.15)'
                          : textBorder === 'dashed' ? '2px dashed rgba(255, 255, 255, 0.4)' 
                          : undefined,
                        boxShadow: textGlow !== 'none' && textBg !== 'none'
                          ? `0 0 15px ${textGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : textGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)'}`
                          : undefined,
                        textShadow: textGlow !== 'none' && textBg === 'none'
                          ? `0 0 8px ${textGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : textGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)'}`
                          : undefined
                      }}
                      className={`text-center break-words max-w-[85%] leading-relaxed transition-all duration-100 px-4 py-2 ${selectedFont} ${
                        textBg === 'dark' ? 'bg-black/80 text-white shadow-xl' : ''
                      } ${
                        textBg === 'light' ? 'bg-white/95 text-black shadow-xl' : ''
                      } ${
                        textBg === 'green' ? 'bg-black/90 text-[#00FF00]' : ''
                      } ${
                        textBg === 'translucent' ? 'bg-neutral-900/40 text-white' : ''
                      } ${
                        textBg === 'none' ? 'text-white' : ''
                      }`}
                    >
                      {textInput}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-neutral-600">
                      <Sparkles size={24} className="animate-pulse" />
                      <p className="text-[10px] font-mono uppercase tracking-widest">Vista previa del estado</p>
                    </div>
                  )}
                  
                  <span className="absolute bottom-4 right-6 font-mono text-[8px] text-neutral-800 uppercase tracking-widest">Zixi Text-Only Mode</span>
                </div>

                {textInput.trim() && (
                  <p className="text-[10px] text-center font-mono text-neutral-500 uppercase tracking-widest leading-relaxed -mt-2">
                    💡 ¡Arrastra las letras arriba para cambiar su posición!
                  </p>
                )}

                {/* Font Selector & Text Area Input */}
                <div className="flex flex-col gap-3.5 text-left bg-neutral-950 p-4 border border-neutral-900 rounded-3xl max-h-[360px] overflow-y-auto">
                  
                  {/* Font Preset selector */}
                  <div>
                    <span className="text-[9px] font-mono text-neutral-500 uppercase tracking-wider pl-1 block mb-1">Tipografía:</span>
                    <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                      {FONTS_PRESETS.map((font) => (
                        <button
                          key={font.class}
                          type="button"
                          onClick={() => setSelectedFont(font.class)}
                          className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                            selectedFont === font.class
                              ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                              : 'bg-neutral-900 border-neutral-850 text-neutral-400 hover:text-white'
                          }`}
                        >
                          {font.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Text Background preset choice */}
                  <div>
                    <span className="text-[9px] font-mono text-neutral-500 uppercase tracking-wider pl-1 block mb-1">Fondo de texto:</span>
                    <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                      {[
                        { id: 'none', label: '🚫 Ninguno' },
                        { id: 'dark', label: '🌑 Oscuro' },
                        { id: 'light', label: '☀️ Claro' },
                        { id: 'green', label: '🟢 Neón' },
                        { id: 'translucent', label: '🌫️ Translúcido' }
                      ].map((bg) => (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() => setTextBg(bg.id)}
                          className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                            textBg === bg.id
                              ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                              : 'bg-neutral-900 border-neutral-850 text-neutral-400 hover:text-white'
                          }`}
                        >
                          {bg.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Text Rounding choice */}
                  <div>
                    <span className="text-[9px] font-mono text-neutral-500 uppercase tracking-wider pl-1 block mb-1">Redondear fondo:</span>
                    <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                      {[
                        { id: 0, label: 'Recto (0px)' },
                        { id: 8, label: 'Suave (8px)' },
                        { id: 16, label: 'Curvo (16px)' },
                        { id: 24, label: 'Redondo (24px)' },
                        { id: 99, label: 'Píldora (99px)' }
                      ].map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setTextRounding(p.id)}
                          className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                            textRounding === p.id
                              ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                              : 'bg-neutral-900 border-neutral-850 text-neutral-400 hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Text Border choice */}
                  <div>
                    <span className="text-[9px] font-mono text-neutral-500 uppercase tracking-wider pl-1 block mb-1">Estilo de borde:</span>
                    <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                      {[
                        { id: 'none', label: '🚫 Ninguno' },
                        { id: 'neon', label: '🟢 Neón' },
                        { id: 'white', label: '⚪ Blanco' },
                        { id: 'solid', label: '🌫️ Fino' },
                        { id: 'dashed', label: '🏁 Rayado' }
                      ].map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setTextBorder(p.id)}
                          className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                            textBorder === p.id
                              ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                              : 'bg-neutral-900 border-neutral-850 text-neutral-400 hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Glow presets */}
                  <div>
                    <span className="text-[9px] font-mono text-neutral-500 uppercase tracking-wider pl-1 block mb-1">Efecto Resplandor (Glow):</span>
                    <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                      {[
                        { id: 'none', label: '🚫 Ninguno' },
                        { id: 'neon-glow', label: '🟢 Neón' },
                        { id: 'white-glow', label: '⚪ Blanco' },
                        { id: 'red-glow', label: '🔴 Rojo' }
                      ].map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setTextGlow(p.id)}
                          className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                            textGlow === p.id
                              ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                              : 'bg-neutral-900 border-neutral-850 text-neutral-400 hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Font Size & Rotation sliders */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between pl-1">
                        <span className="text-[9px] font-mono text-neutral-500 uppercase tracking-wider">Tamaño:</span>
                        <span className="text-[9px] font-mono text-[#00FF00] font-black">{textSize}px</span>
                      </div>
                      <input
                        type="range"
                        min="14"
                        max="52"
                        value={textSize}
                        onChange={(e) => setTextSize(Number(e.target.value))}
                        className="w-full accent-[#00FF00] h-1 bg-neutral-900 rounded-lg cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between pl-1">
                        <span className="text-[9px] font-mono text-neutral-500 uppercase tracking-wider">Rotación:</span>
                        <span className="text-[9px] font-mono text-[#00FF00] font-black">{textRotation}°</span>
                      </div>
                      <input
                        type="range"
                        min="-180"
                        max="180"
                        value={textRotation}
                        onChange={(e) => setTextRotation(Number(e.target.value))}
                        className="w-full accent-[#00FF00] h-1 bg-neutral-900 rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Reset Position button */}
                  <div className="flex justify-end">
                    <button
                      onClick={() => setTextPos({ x: 50, y: 50 })}
                      className="text-[9px] font-mono text-neutral-400 uppercase tracking-wider hover:text-white flex items-center gap-1"
                      type="button"
                    >
                      🔄 Centrar letras
                    </button>
                  </div>

                  {/* Text area */}
                  <div className="relative mt-1">
                    <textarea
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value.slice(0, 150))}
                      placeholder="Escribe lo que estás pensando para tu post de texto..."
                      className="w-full bg-neutral-900 border border-neutral-850 rounded-2xl px-4 py-3 text-xs text-neutral-200 placeholder-neutral-600 focus:outline-none focus:border-[#00FF00] min-h-[70px] resize-none"
                    />
                    <span className="absolute bottom-2 right-3 font-mono text-[8px] text-neutral-600">
                      {textInput.length}/150
                    </span>
                  </div>

                  <button
                    onClick={handlePublishTextOnly}
                    disabled={!textInput.trim()}
                    className="w-full py-3.5 bg-[#00FF00] hover:bg-white text-black disabled:bg-neutral-900 disabled:text-neutral-700 font-black text-xs uppercase tracking-widest rounded-xl flex items-center justify-center gap-1.5 transition-all duration-200 shadow-md"
                  >
                    Generar Imagen de Texto
                  </button>
                </div>
              </div>
            )}

          </div>
        ) : loading ? (
          /* Live Camera Loading Viewfinder */
          <div className="w-full aspect-square max-w-md rounded-[40px] md:rounded-[48px] border-4 border-neutral-800 bg-neutral-950 flex flex-col items-center justify-center p-8 text-center gap-3 animate-pulse shadow-2xl my-auto">
            <div className="w-8 h-8 border-2 border-neutral-800 border-t-[#00FF00] rounded-full animate-spin" />
            <p className="font-mono text-[10px] text-neutral-600 uppercase tracking-widest">Iniciando cámara...</p>
          </div>
        ) : hasCamera ? (
          /* Live Camera Active Viewfinder */
          <div className="relative w-full aspect-square max-w-[340px] xs:max-w-[360px] md:max-w-md rounded-[32px] md:rounded-[48px] overflow-hidden border-4 border-neutral-800 bg-black shadow-2xl flex items-center justify-center group my-auto">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            
            {/* Warning banner overlay if using mock stream */}
            {isMockStream && (
              <div className="absolute top-4 inset-x-4 bg-amber-500/95 backdrop-blur-md text-black font-black text-[9px] uppercase tracking-wider py-2 px-3 rounded-xl flex flex-col gap-1 shadow-lg border border-amber-400 z-10">
                <div className="flex items-center gap-1.5">
                  <AlertCircle size={12} className="shrink-0 animate-bounce" />
                  <span className="flex-1 text-left leading-normal">
                    ¡Cámara Simulada! El navegador bloqueó la cámara física.
                  </span>
                </div>
                <div className="flex gap-2 items-center justify-between mt-1 pt-1 border-t border-black/10">
                  <span className="text-[8px] opacity-80">Funciona al 100% para capturar foto</span>
                  <button
                    onClick={() => onSetViewOnlyMode(true)}
                    className="bg-black text-white px-2 py-0.5 rounded text-[8px] font-black hover:bg-neutral-900 transition-colors"
                  >
                    SUBIR FOTO REAL
                  </button>
                </div>
              </div>
            )}

            <div className="absolute inset-6 border-l border-t border-white/20 w-8 h-8 rounded-tl-xl pointer-events-none animate-pulse" />
            <div className="absolute inset-y-6 right-6 border-r border-t border-white/20 w-8 h-8 rounded-tr-xl pointer-events-none animate-pulse" />
            <div className="absolute inset-x-6 bottom-6 border-l border-b border-white/20 w-8 h-8 rounded-bl-xl pointer-events-none animate-pulse" />
            <div className="absolute right-6 bottom-6 border-r border-b border-white/20 w-8 h-8 rounded-br-xl pointer-events-none animate-pulse" />
          </div>
        ) : (
          /* Robust Error / Permission Blocked Viewfinder with retry mechanisms (Only as a absolute last resort if both fail) */
          <div className="w-full aspect-square max-w-md rounded-[40px] md:rounded-[48px] border-4 border-neutral-800 bg-neutral-950 flex flex-col items-center justify-center p-6 text-center gap-3 shadow-2xl my-auto relative overflow-hidden select-none">
            <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500 mb-1">
              <AlertCircle size={22} />
            </div>
            <div>
              <h4 className="text-xs font-black text-white uppercase tracking-wider mb-1">Cámara no disponible</h4>
              <p className="text-[10px] font-mono text-neutral-400 max-w-[280px] leading-relaxed mx-auto">
                {cameraError}
              </p>
            </div>
            <div className="flex flex-col gap-2 w-full max-w-[250px] mt-1">
              <button
                onClick={() => {
                  window.open(window.location.origin, '_blank');
                }}
                className="w-full py-2.5 bg-[#00FF00] hover:bg-white text-black font-black text-[10px] uppercase tracking-wider rounded-xl transition-all shadow-md active:scale-[0.98]"
              >
                🚀 Abrir en Navegador Real (iPhone)
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setCameraError(null);
                    setRetryCount(prev => prev + 1);
                  }}
                  className="flex-1 py-2 bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-white font-black text-[9px] uppercase tracking-wider rounded-xl transition-all"
                >
                  Reintentar
                </button>
                <button
                  onClick={() => onSetViewOnlyMode(true)}
                  className="flex-1 py-2 bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-neutral-400 font-black text-[9px] uppercase tracking-wider rounded-xl transition-all"
                >
                  Subir Foto
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Action / Capture Controls Bottom */}
      {!isViewOnlyMode && (
        <div className="flex flex-col items-center gap-4 mt-4 mb-2 shrink-0">
          <div className="flex items-center justify-center gap-6">
            <button
              onClick={handleCapturePhoto}
              className="w-16 h-16 rounded-full bg-white hover:bg-[#00FF00] border-4 border-black p-1 flex items-center justify-center transition-all duration-300 transform active:scale-95 shadow-xl hover:shadow-[#00FF00]/20 group"
              title="Tomar foto"
            >
              <div className="w-full h-full rounded-full bg-black group-hover:bg-[#00FF00] transition-colors flex items-center justify-center">
                <Camera size={24} className="text-white group-hover:text-black transition-colors animate-pulse" />
              </div>
            </button>
            
            <button
              onClick={toggleCameraFacing}
              className="p-3 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-white rounded-xl transition-all flex items-center justify-center"
              title="Girar cámara"
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>
      )}

      {/* INTERACTIVE 1:1 CROP MODAL OVERLAY */}
      {cropImageSrc && (
        <div className="fixed inset-0 bg-black/95 z-[60] flex flex-col justify-between p-6 font-sans">
          <div className="flex justify-between items-center max-w-md w-full mx-auto shrink-0">
            <span className="font-mono text-xs uppercase tracking-widest text-[#00FF00]">RECORTE DE FOTO 1:1</span>
            <button
              onClick={() => setCropImageSrc(null)}
              className="text-xs uppercase tracking-wider font-extrabold text-neutral-500 hover:text-white"
            >
              Cancelar
            </button>
          </div>

          <div className="flex-1 flex flex-col justify-center items-center max-w-md w-full mx-auto gap-4 my-3">
            <div className="text-center">
              <p className="text-xs text-neutral-300 uppercase tracking-wider font-extrabold">Ajusta tu foto</p>
              <p className="text-[10px] text-neutral-500 font-mono uppercase tracking-widest mt-1">Arrastra para encuadrar y usa el zoom inferior</p>
            </div>

            {/* Viewport Frame Container */}
            <div 
              onMouseDown={handleCropDragStart}
              onTouchStart={handleCropDragStart}
              className="relative w-full max-w-[310px] aspect-square rounded-[40px] overflow-hidden border-4 border-[#00FF00] bg-neutral-950 shadow-[0_0_30px_rgba(0,255,0,0.15)] flex items-center justify-center cursor-move touch-none select-none"
            >
              {/* Image with zoom and translations */}
              <img 
                src={cropImageSrc} 
                alt="Encuadre" 
                style={{
                  transform: `translate(${cropOffset.x}px, ${cropOffset.y}px) scale(${cropScale})`,
                  transformOrigin: 'center center',
                  maxHeight: '100%',
                  maxWidth: '100%',
                  objectFit: 'contain'
                }}
                className="pointer-events-none select-none"
              />

              {/* Bounding box guide corners */}
              <div className="absolute top-4 left-4 w-4 h-4 border-t-2 border-l-2 border-white/40" />
              <div className="absolute top-4 right-4 w-4 h-4 border-t-2 border-r-2 border-white/40" />
              <div className="absolute bottom-4 left-4 w-4 h-4 border-b-2 border-l-2 border-white/40" />
              <div className="absolute bottom-4 right-4 w-4 h-4 border-b-2 border-r-2 border-white/40" />
            </div>

            {/* Zoom Slider Controls */}
            <div className="w-full bg-neutral-950 border border-neutral-900 rounded-3xl p-4 space-y-2 shrink-0">
              <div className="flex justify-between items-center text-[10px] font-mono text-neutral-400 uppercase">
                <span>Zoom del encuadre:</span>
                <span className="text-[#00FF00] font-bold">{Math.round(cropScale * 100)}%</span>
              </div>
              <input
                type="range"
                min="1"
                max="3"
                step="0.05"
                value={cropScale}
                onChange={(e) => setCropScale(parseFloat(e.target.value))}
                className="w-full accent-[#00FF00] bg-neutral-900 h-1 rounded-lg cursor-pointer"
              />
              <div className="flex justify-between text-[8px] text-neutral-600 font-mono">
                <span>1.0x (Original)</span>
                <span>3.0x (Súper Zoom)</span>
              </div>
            </div>
          </div>

          <div className="max-w-md w-full mx-auto shrink-0">
            <button
              onClick={handleExecuteCrop}
              className="w-full py-3.5 bg-[#00FF00] hover:bg-white text-black rounded-2xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 transition-all shadow-lg active:scale-95"
            >
              Recortar y continuar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
