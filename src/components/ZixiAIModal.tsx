import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Sparkles, RotateCcw, Send, Edit3, Move, Maximize, RotateCw, Smile, Star, Shield, HelpCircle } from 'lucide-react';

interface ZixiAIModalProps {
  image: string; // Base64 data URL
  onPublish: (
    overlayText?: string,
    overlayFont?: string,
    overlayPosition?: string,
    onlyBestFriends?: boolean,
    overlayX?: number,
    overlayY?: number,
    overlayRotation?: number,
    overlaySize?: number,
    overlayBg?: string,
    overlayRounding?: number,
    overlayBorder?: string,
    overlayGlow?: string
  ) => void;
  onRetake: () => void;
  onSkip: () => void;
}

const FONTS_PRESETS = [
  { name: 'SANS', class: 'font-sans' },
  { name: 'MONO', class: 'font-mono' },
  { name: 'GEOMETRIC', class: 'font-space' },
  { name: 'SERIF', class: 'font-playfair' },
  { name: 'NEON', class: 'font-mono text-[#00FF00]' },
  { name: 'BEBAS', class: 'font-bebas tracking-wider' },
  { name: 'CURSIVE', class: 'font-caveat' },
  { name: 'BOLD', class: 'font-syne font-black' },
  { name: 'RETRO', class: 'font-pixel text-[10px]' }
];

const BACKGROUNDS_PRESETS = [
  { id: 'none', label: '🚫 Ninguno' },
  { id: 'dark', label: '🌑 Oscuro' },
  { id: 'light', label: '☀️ Claro' },
  { id: 'green', label: '🟢 Neón' },
  { id: 'translucent', label: '🌫️ Translúcido' }
];

const BORDER_PRESETS = [
  { id: 'none', label: '🚫 Ninguno' },
  { id: 'neon', label: '🟢 Neón' },
  { id: 'white', label: '⚪ Blanco' },
  { id: 'solid', label: '🌫️ Fino' },
  { id: 'dashed', label: '🏁 Rayado' }
];

const GLOW_PRESETS = [
  { id: 'none', label: '🚫 Ninguno' },
  { id: 'neon-glow', label: '🟢 Neón' },
  { id: 'white-glow', label: '⚪ Blanco' },
  { id: 'red-glow', label: '🔴 Rojo' }
];

const ROUNDING_PRESETS = [
  { id: 0, label: 'Recto (0px)' },
  { id: 8, label: 'Suave (8px)' },
  { id: 16, label: 'Curvo (16px)' },
  { id: 24, label: 'Redondo (24px)' },
  { id: 99, label: 'Píldora (99px)' }
];

export default function ZixiAIModal({
  image,
  onPublish,
  onRetake,
  onSkip
}: ZixiAIModalProps) {
  const [loadingAI, setLoadingAI] = useState<boolean>(true);
  const [feedback, setFeedback] = useState<string>('');
  const [error, setError] = useState<string>('');

  // Editing overlays
  const [overlayText, setOverlayText] = useState<string>('');
  const [selectedFont, setSelectedFont] = useState<number>(0);
  const [onlyBestFriends, setOnlyBestFriends] = useState<boolean>(false);
  const [suggestingCaption, setSuggestingCaption] = useState<boolean>(false);

  // Advanced overlay state variables
  const [overlayX, setOverlayX] = useState<number>(50);
  const [overlayY, setOverlayY] = useState<number>(80);
  const [overlayRotation, setOverlayRotation] = useState<number>(0);
  const [overlaySize, setOverlaySize] = useState<number>(14);
  const [overlayBg, setOverlayBg] = useState<string>('none');
  const [overlayRounding, setOverlayRounding] = useState<number>(16);
  const [overlayBorder, setOverlayBorder] = useState<string>('none');
  const [overlayGlow, setOverlayGlow] = useState<string>('none');
  const [isDragging, setIsDragging] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    async function fetchAIFeedback() {
      try {
        const response = await fetch('/api/zixi-vibe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image })
        });
        if (!response.ok) {
          throw new Error('Error en el análisis de Zixi AI');
        }
        const data = await response.json();
        if (active) {
          setFeedback(data.feedback || "Vibra capturada correctamente.");
        }
      } catch (err: any) {
        console.error('Zixi AI Error:', err);
        if (active) {
          setError('Zixi AI no disponible.');
          setFeedback('¡Brutal! Esa vibra es 100% real.'); 
        }
      } finally {
        if (active) {
          setLoadingAI(false);
        }
      }
    }
    fetchAIFeedback();
    return () => {
      active = false;
    };
  }, [image]);

  const handleSuggestCaption = async () => {
    try {
      setSuggestingCaption(true);
      const response = await fetch('/api/suggest-caption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image })
      });
      if (response.ok) {
        const data = await response.json();
        if (data.caption) {
          setOverlayText(data.caption);
        }
      }
    } catch (err) {
      console.error('Error suggesting caption:', err);
    } finally {
      setSuggestingCaption(false);
    }
  };

  // Drag handles for mouse and touch positioning
  const handleDragStart = (clientX: number, clientY: number, rect: DOMRect) => {
    setIsDragging(true);
    
    const handleMove = (moveX: number, moveY: number) => {
      const xPercent = Math.max(5, Math.min(95, ((moveX - rect.left) / rect.width) * 100));
      const yPercent = Math.max(5, Math.min(95, ((moveY - rect.top) / rect.height) * 100));
      setOverlayX(Math.round(xPercent));
      setOverlayY(Math.round(yPercent));
    };

    const onMouseMove = (e: MouseEvent) => {
      handleMove(e.clientX, e.clientY);
    };

    const onMouseUp = () => {
      setIsDragging(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    const card = document.getElementById('text-card-preview-modal');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    handleDragStart(e.clientX, e.clientY, rect);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    const card = document.getElementById('text-card-preview-modal');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    setIsDragging(true);

    const onTouchMove = (moveEvent: TouchEvent) => {
      const moveTouch = moveEvent.touches[0];
      const xPercent = Math.max(5, Math.min(95, ((moveTouch.clientX - rect.left) / rect.width) * 100));
      const yPercent = Math.max(5, Math.min(95, ((moveTouch.clientY - rect.top) / rect.height) * 100));
      setOverlayX(Math.round(xPercent));
      setOverlayY(Math.round(yPercent));
    };

    const onTouchEnd = () => {
      setIsDragging(false);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };

    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('touchend', onTouchEnd);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/95 z-50 flex flex-col justify-between p-6 font-sans overflow-y-auto"
      id="zixi_ai_modal"
    >
      {/* Header */}
      <div className="flex justify-between items-center max-w-md w-full mx-auto shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-[#00FF00] animate-pulse" />
          <span className="font-mono text-xs uppercase tracking-widest text-neutral-400">ESTUDIO DE DISEÑO</span>
        </div>
        <button
          onClick={onSkip}
          className="text-xs uppercase tracking-wider font-extrabold text-neutral-500 hover:text-white transition-colors"
        >
          Omitir Paso
        </button>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col justify-start items-center max-w-md w-full mx-auto gap-4 my-3">
        
        {/* Interactive Preview Canvas */}
        <div 
          id="text-card-preview-modal"
          className="relative w-full max-w-[310px] aspect-square rounded-[40px] overflow-hidden border-4 border-neutral-900 bg-neutral-950 shadow-2xl flex items-center justify-center select-none"
        >
          <img src={image} alt="Zixi Moment" className="w-full h-full object-cover pointer-events-none" />
          
          {/* Draggable and Rotatable Text overlay */}
          {overlayText && (
            <div 
              onMouseDown={handleMouseDown}
              onTouchStart={handleTouchStart}
              style={{
                position: 'absolute',
                left: `${overlayX}%`,
                top: `${overlayY}%`,
                transform: `translate(-50%, -50%) rotate(${overlayRotation}deg)`,
                cursor: 'move',
                touchAction: 'none',
                maxWidth: '90%',
                width: 'max-content',
                textAlign: 'center',
                zIndex: 40
              }}
              className={`select-none active:scale-105 transition-transform duration-100 drop-shadow-[0_4px_6px_rgba(0,0,0,0.95)] ${
                isDragging ? 'opacity-80 scale-105 border-dashed border border-[#00FF00]/40' : ''
              }`}
            >
              <span 
                style={{ 
                  fontSize: `${overlaySize}px`,
                  lineHeight: '1.2',
                  borderRadius: `${overlayRounding}px`,
                  border: overlayBorder === 'neon' ? '2px solid #00FF00' 
                    : overlayBorder === 'white' ? '2px solid #FFFFFF' 
                    : overlayBorder === 'solid' ? '2px solid rgba(255, 255, 255, 0.15)'
                    : overlayBorder === 'dashed' ? '2px dashed rgba(255, 255, 255, 0.4)' 
                    : undefined,
                  boxShadow: overlayGlow !== 'none' && overlayBg !== 'none'
                    ? `0 0 15px ${overlayGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : overlayGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)'}`
                    : undefined,
                  textShadow: overlayGlow !== 'none' && overlayBg === 'none'
                    ? `0 0 8px ${overlayGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : overlayGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)'}`
                    : undefined
                }}
                className={`
                  ${FONTS_PRESETS[selectedFont].class} 
                  font-black break-words block px-4 py-2
                  ${overlayBg === 'dark' ? 'bg-black/80 backdrop-blur-sm text-white shadow-xl' : ''}
                  ${overlayBg === 'light' ? 'bg-white/95 backdrop-blur-sm text-black shadow-xl' : ''}
                  ${overlayBg === 'green' ? 'bg-black/90 text-[#00FF00]' : ''}
                  ${overlayBg === 'translucent' ? 'bg-neutral-900/40 text-white shadow-sm' : ''}
                  ${overlayBg === 'none' ? 'text-white' : ''}
                `}
              >
                {overlayText}
              </span>
            </div>
          )}

          <div className="absolute bottom-3 right-3 bg-black/85 px-2.5 py-1 rounded-full font-mono text-[8px] uppercase tracking-wider text-neutral-400 border border-neutral-900 flex items-center gap-1">
            <Move size={8} className="text-[#00FF00]" /> Arrastra para situar
          </div>

          <div className="absolute top-3 left-3 bg-black/75 px-3 py-1 rounded-full font-mono text-[9px] uppercase tracking-widest text-white border border-neutral-800">
            Preview
          </div>
        </div>

        {/* Zixi AI Vibe feedback strip */}
        {!loadingAI && feedback && (
          <div className="w-full bg-[#00FF00]/5 border border-[#00FF00]/20 rounded-2xl p-3 text-left">
            <p className="text-[10px] font-mono text-[#00FF00] uppercase tracking-wider mb-0.5">Zixi AI Análisis:</p>
            <p className="text-xs text-neutral-300 leading-normal italic">"{feedback}"</p>
          </div>
        )}

        {/* Editing Workspace Panel */}
        <div className="w-full bg-neutral-950 border border-neutral-900 rounded-3xl p-4 space-y-3.5 max-h-[350px] overflow-y-auto">
          <div className="flex items-center justify-between">
            <span className="font-black text-[10px] text-neutral-400 uppercase tracking-wider flex items-center gap-1">
              <Edit3 size={11} /> ESTUDIO DE DISEÑO
            </span>
            <button
              onClick={handleSuggestCaption}
              disabled={suggestingCaption}
              className="text-[9px] uppercase tracking-wider font-mono font-black text-[#00FF00] hover:text-white transition-colors flex items-center gap-1 disabled:opacity-50"
            >
              <Sparkles size={10} /> {suggestingCaption ? 'Pensando...' : 'Zixi AI Caption'}
            </button>
          </div>

          {/* Text Input */}
          <input
            type="text"
            placeholder="Escribe el texto de tu foto..."
            value={overlayText}
            onChange={(e) => setOverlayText(e.target.value)}
            className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-[#00FF00] font-sans shadow-inner"
          />

          <div className="space-y-3.5">
            {/* Font preset buttons */}
            <div>
              <div className="text-[8px] text-neutral-500 font-mono uppercase tracking-wider mb-1.5">FUENTES:</div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                {FONTS_PRESETS.map((font, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedFont(idx)}
                    className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                      selectedFont === idx
                        ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {font.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Background pill selector */}
            <div>
              <div className="text-[8px] text-neutral-500 font-mono uppercase tracking-wider mb-1.5">FONDO DE TEXTO:</div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                {BACKGROUNDS_PRESETS.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setOverlayBg(bg.id)}
                    className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                      overlayBg === bg.id
                        ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Rounding preset buttons */}
            <div>
              <div className="text-[8px] text-neutral-500 font-mono uppercase tracking-wider mb-1.5">REDONDEAR TEXTO:</div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                {ROUNDING_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setOverlayRounding(p.id)}
                    className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                      overlayRounding === p.id
                        ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Border preset buttons */}
            <div>
              <div className="text-[8px] text-neutral-500 font-mono uppercase tracking-wider mb-1.5">BORDE:</div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                {BORDER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setOverlayBorder(p.id)}
                    className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                      overlayBorder === p.id
                        ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Glow preset buttons */}
            <div>
              <div className="text-[8px] text-neutral-500 font-mono uppercase tracking-wider mb-1.5">RESPLANDOR (GLOW / NEÓN):</div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none items-center">
                {GLOW_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setOverlayGlow(p.id)}
                    className={`flex-none px-2.5 py-1 rounded-lg text-[9px] font-mono border transition-all ${
                      overlayGlow === p.id
                        ? 'bg-[#00FF00] border-[#00FF00] text-black font-black'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Text Size Slider & Rotation Slider */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="flex justify-between text-[8px] text-neutral-500 font-mono uppercase">
                  <span>TAMAÑO:</span>
                  <span className="text-[#00FF00] font-bold">{overlaySize}px</span>
                </div>
                <div className="flex items-center gap-2">
                  <Maximize size={12} className="text-neutral-500 shrink-0" />
                  <input
                    type="range"
                    min="10"
                    max="48"
                    value={overlaySize}
                    onChange={(e) => setOverlaySize(parseInt(e.target.value))}
                    className="w-full accent-[#00FF00] bg-neutral-900 h-1 rounded-lg cursor-pointer"
                  />
                </div>
              </div>

              {/* Text Rotation Slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[8px] text-neutral-500 font-mono uppercase">
                  <span>ROTACIÓN:</span>
                  <span className="text-[#00FF00] font-bold">{overlayRotation}°</span>
                </div>
                <div className="flex items-center gap-2">
                  <RotateCw size={12} className="text-neutral-500 shrink-0" />
                  <input
                    type="range"
                    min="-180"
                    max="180"
                    value={overlayRotation}
                    onChange={(e) => setOverlayRotation(parseInt(e.target.value))}
                    className="w-full accent-[#00FF00] bg-neutral-900 h-1 rounded-lg cursor-pointer"
                  />
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* Buttons Panel */}
      <div className="max-w-md w-full mx-auto flex flex-col gap-2 shrink-0">
        <button
          onClick={() => setOnlyBestFriends(!onlyBestFriends)}
          className={`w-full py-2.5 rounded-xl text-xs font-black uppercase tracking-wider border flex items-center justify-center gap-2 transition-all ${
            onlyBestFriends
              ? 'bg-amber-400 text-black border-amber-400 font-extrabold shadow-[0_0_15px_rgba(251,191,36,0.3)]'
              : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
          }`}
          type="button"
        >
          {onlyBestFriends ? '⭐ Sólo para Mejores Amigos' : '👥 Visible para Todos'}
        </button>

        <button
          onClick={() => onPublish(
            overlayText, 
            FONTS_PRESETS[selectedFont].class, 
            `top-[${overlayY}%] left-[${overlayX}%]`, // backward fallback
            onlyBestFriends,
            overlayX,
            overlayY,
            overlayRotation,
            overlaySize,
            overlayBg,
            overlayRounding,
            overlayBorder,
            overlayGlow
          )}
          disabled={loadingAI && overlayText === ''}
          className="w-full py-3 bg-[#00FF00] text-black hover:bg-white rounded-2xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 transition-all shadow-lg active:scale-95"
          id="zixi_btn_publish"
        >
          <Send size={13} /> Compartir momento
        </button>
        <button
          onClick={onRetake}
          className="w-full py-2.5 bg-neutral-900 text-white hover:bg-neutral-800 border border-neutral-800 rounded-xl font-black uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 transition-colors"
          id="zixi_btn_retake"
        >
          <RotateCcw size={12} /> Repetir captura
        </button>
      </div>
    </motion.div>
  );
}
