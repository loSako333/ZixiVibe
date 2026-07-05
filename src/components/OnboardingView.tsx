import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Camera, Upload, Check, AlertCircle, ChevronRight, Sparkles, User, Search } from 'lucide-react';
import { UserProfile } from '../types';
import { checkUsernameUnique } from '../lib/dbService';

interface OnboardingProps {
  initialEmail: string;
  initialPhotoUrl?: string;
  initialDisplayName?: string;
  uid: string;
  onComplete: (profileData: UserProfile) => void;
}

export default function OnboardingView({
  initialEmail,
  initialPhotoUrl = '',
  initialDisplayName = '',
  uid,
  onComplete
}: OnboardingProps) {
  const [step, setStep] = useState<number>(1);
  const totalSteps = 4;

  // Step States
  const [photoUrl, setPhotoUrl] = useState<string>(initialPhotoUrl);
  const [username, setUsername] = useState<string>('');
  const [displayName, setDisplayName] = useState<string>(initialDisplayName);
  const [selectedFriends, setSelectedFriends] = useState<string[]>(['demo_sofia', 'demo_mateo']); // Auto-preselect demo friends for ease of play

  // UI States
  const [isCheckingUsername, setIsCheckingUsername] = useState<boolean>(false);
  const [isUsernameUnique, setIsUsernameUnique] = useState<boolean | null>(null);
  const [usernameError, setUsernameError] = useState<string>('');
  
  // Camera capture inside onboarding (for avatar)
  const [showCamera, setShowCamera] = useState<boolean>(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Check username uniqueness in real-time
  useEffect(() => {
    if (step !== 2) return;
    
    const cleanUsername = username.trim().toLowerCase().replace('@', '');
    if (!cleanUsername) {
      setIsUsernameUnique(null);
      setUsernameError('');
      return;
    }

    if (cleanUsername.length < 3) {
      setIsUsernameUnique(false);
      setUsernameError('El usuario debe tener al menos 3 caracteres');
      return;
    }

    if (!/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
      setIsUsernameUnique(false);
      setUsernameError('Solo se permiten letras, números y guiones bajos');
      return;
    }

    const timer = setTimeout(async () => {
      setIsCheckingUsername(true);
      try {
        const unique = await checkUsernameUnique(cleanUsername, uid);
        setIsUsernameUnique(unique);
        setUsernameError(unique ? '' : 'Este @usuario ya está ocupado');
      } catch (err) {
        console.error(err);
      } finally {
        setIsCheckingUsername(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [username, step, uid]);

  // Handle avatar upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setPhotoUrl(event.target.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  // Start Camera for Avatar
  const startAvatarCamera = async () => {
    setShowCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 300, height: 300, facingMode: 'user' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.error('Error opening camera for onboarding avatar:', err);
      alert('No se pudo acceder a la cámara');
      setShowCamera(false);
    }
  };

  // Take Avatar Photo
  const captureAvatar = () => {
    if (videoRef.current) {
      const canvas = document.createElement('canvas');
      canvas.width = 300;
      canvas.height = 300;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.translate(300, 0);
        ctx.scale(-1, 1); // mirror effect
        ctx.drawImage(videoRef.current, 0, 0, 300, 300);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setPhotoUrl(dataUrl);
      }
      stopAvatarCamera();
    }
  };

  const stopAvatarCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setShowCamera(false);
  };

  // Clean up stream on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const handleNextStep = () => {
    if (step < totalSteps) {
      setStep(prev => prev + 1);
    } else {
      // Create final profile
      const finalProfile: UserProfile = {
        uid,
        email: initialEmail,
        username: username.trim().toLowerCase().replace('@', ''),
        displayName: displayName.trim() || `Usuario ${username}`,
        photoUrl: photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80',
        friends: selectedFriends, // Preselected demo friends
        streak: 1, // Start with streak of 1 on sign up
        createdAt: new Date().toISOString(),
        settings: {
          expiresDuration: 12, // 12 hours
          pushNotifications: { photos: true, messages: true, requests: true },
          privacyRequests: 'anyone'
        }
      };
      onComplete(finalProfile);
    }
  };

  // Skip step 4 (Add Friends) or finish
  const handleSkipOrFinish = () => {
    handleNextStep();
  };

  return (
    <div id="onboarding_container" className="flex flex-col min-h-screen bg-black text-white px-6 py-10 justify-between font-sans">
      {/* Upper Progress Pill */}
      <div id="onboarding_progress_bar" className="w-full max-w-md mx-auto">
        <div className="flex gap-2 justify-between items-center mb-6">
          {Array.from({ length: totalSteps }).map((_, i) => (
            <div
              key={i}
              id={`step_pill_${i + 1}`}
              className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                i + 1 <= step ? 'bg-[#00FF00]' : 'bg-neutral-800'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Main Form/Content Step Container */}
      <div className="flex-1 flex flex-col justify-center items-center max-w-md w-full mx-auto my-auto py-4">
        <AnimatePresence mode="wait">
          {/* STEP 1: PHOTO */}
          {step === 1 && (
            <motion.div
              key="step_photo"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
              className="w-full flex flex-col items-center text-center"
              id="step_photo_content"
            >
              <h1 className="text-3xl font-black tracking-tighter uppercase mb-2">Tu foto de perfil</h1>
              <p className="text-neutral-400 text-sm mb-8">Usa tu foto actual de Google, sube un archivo o captura una ahora mismo.</p>

              {showCamera ? (
                <div className="relative w-64 h-64 rounded-full overflow-hidden border-4 border-[#00FF00] mb-6 bg-neutral-900">
                  <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                  <button
                    onClick={captureAvatar}
                    className="absolute bottom-4 left-1/2 transform -translate-x-1/2 bg-[#00FF00] text-black px-4 py-2 rounded-full font-bold text-xs uppercase tracking-wider hover:bg-white transition-colors"
                  >
                    Capturar
                  </button>
                </div>
              ) : (
                <div className="relative w-48 h-48 rounded-full mb-8 group">
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt="Avatar Preview"
                      className="w-full h-full rounded-full object-cover border-4 border-neutral-800 group-hover:border-[#00FF00] transition-colors"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-neutral-900 flex items-center justify-center border-4 border-dashed border-neutral-700">
                      <User size={64} className="text-neutral-500" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/60 rounded-full opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity gap-2">
                    <label className="cursor-pointer p-2 bg-neutral-900 hover:bg-[#00FF00] hover:text-black rounded-full transition-colors">
                      <Upload size={18} />
                      <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
                    </label>
                    <button
                      onClick={startAvatarCamera}
                      className="p-2 bg-neutral-900 hover:bg-[#00FF00] hover:text-black rounded-full transition-colors"
                    >
                      <Camera size={18} />
                    </button>
                  </div>
                </div>
              )}

              {!showCamera && (
                <div className="flex gap-3 justify-center mb-6">
                  <label className="flex items-center gap-2 px-4 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer">
                    <Upload size={14} /> Subir Foto
                    <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
                  </label>
                  <button
                    onClick={startAvatarCamera}
                    className="flex items-center gap-2 px-4 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-xl text-xs font-bold uppercase tracking-wider"
                  >
                    <Camera size={14} /> Capturar
                  </button>
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 2: USERNAME (@HANDLE) */}
          {step === 2 && (
            <motion.div
              key="step_username"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
              className="w-full flex flex-col items-center text-center"
              id="step_username_content"
            >
              <h1 className="text-3xl font-black tracking-tighter uppercase mb-2">Crea tu @usuario</h1>
              <p className="text-neutral-400 text-sm mb-8">Elige tu alias único en ZixiVibe. Debe ser directo y representarte.</p>

              <div className="relative w-full mb-4">
                <span className="absolute left-4 top-1/2 transform -translate-y-1/2 text-2xl font-bold text-neutral-600">@</span>
                <input
                  type="text"
                  placeholder="usuario"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-10 pr-12 py-4 bg-neutral-900 border border-neutral-800 rounded-2xl text-2xl font-black tracking-tight uppercase text-white focus:outline-none focus:border-[#00FF00] transition-colors"
                  maxLength={15}
                  autoFocus
                />
                
                <div className="absolute right-4 top-1/2 transform -translate-y-1/2">
                  {isCheckingUsername && (
                    <div className="w-5 h-5 border-2 border-[#00FF00]/30 border-t-[#00FF00] rounded-full animate-spin" />
                  )}
                  {!isCheckingUsername && isUsernameUnique === true && (
                    <Check className="text-[#00FF00] w-6 h-6" />
                  )}
                  {!isCheckingUsername && isUsernameUnique === false && (
                    <AlertCircle className="text-red-500 w-6 h-6" />
                  )}
                </div>
              </div>

              {/* Real-time Status Message */}
              <div className="h-6">
                {usernameError && (
                  <p className="text-red-500 text-xs font-semibold uppercase tracking-wider">{usernameError}</p>
                )}
                {!usernameError && isUsernameUnique === true && (
                  <p className="text-[#00FF00] text-xs font-semibold uppercase tracking-wider">¡@ {username.toLowerCase()} está disponible!</p>
                )}
              </div>
            </motion.div>
          )}

          {/* STEP 3: DISPLAY NAME */}
          {step === 3 && (
            <motion.div
              key="step_displayname"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
              className="w-full flex flex-col items-center text-center"
              id="step_displayname_content"
            >
              <h1 className="text-3xl font-black tracking-tighter uppercase mb-2">¿Cómo te llamas?</h1>
              <p className="text-neutral-400 text-sm mb-8">Introduce tu nombre visible. Tus amigos cercanos te reconocerán así.</p>

              <input
                type="text"
                placeholder="Nombre completo"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-5 py-4 bg-neutral-900 border border-neutral-800 rounded-2xl text-xl font-bold text-center text-white focus:outline-none focus:border-[#00FF00] transition-colors"
                maxLength={30}
                autoFocus
              />
            </motion.div>
          )}

          {/* STEP 4: ADD FRIENDS */}
          {step === 4 && (
            <motion.div
              key="step_friends"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
              className="w-full flex flex-col items-center text-center"
              id="step_friends_content"
            >
              <h1 className="text-3xl font-black tracking-tighter uppercase mb-2">Amigos en ZixiVibe</h1>
              <p className="text-neutral-400 text-sm mb-6">Hemos encontrado perfiles activos. Conéctate con ellos para ver sus posts de inmediato.</p>

              {/* Demo friends suggestions list */}
              <div className="w-full flex flex-col gap-3 max-h-64 overflow-y-auto mb-6 pr-1">
                {[
                  { id: 'demo_sofia', handle: '@sofia', name: 'Sofía Valdés', photo: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=150&q=80' },
                  { id: 'demo_mateo', handle: '@mateo', name: 'Mateo Ortiz', photo: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80' },
                  { id: 'demo_alex', handle: '@alex', name: 'Alex G.', photo: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=150&q=80' }
                ].map((friend) => {
                  const isSelected = selectedFriends.includes(friend.id);
                  return (
                    <div
                      key={friend.id}
                      className="flex items-center justify-between p-3 bg-neutral-900 rounded-2xl border border-neutral-800"
                    >
                      <div className="flex items-center gap-3">
                        <img src={friend.photo} alt={friend.name} className="w-10 h-10 rounded-full object-cover" />
                        <div className="text-left">
                          <p className="font-bold text-sm text-white">{friend.name}</p>
                          <p className="text-xs text-neutral-500">{friend.handle}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          setSelectedFriends(prev =>
                            prev.includes(friend.id)
                              ? prev.filter(id => id !== friend.id)
                              : [...prev, friend.id]
                          );
                        }}
                        className={`px-4 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wider transition-all ${
                          isSelected
                            ? 'bg-neutral-800 text-neutral-400'
                            : 'bg-[#00FF00] text-black hover:bg-white'
                        }`}
                      >
                        {isSelected ? 'Agregado' : 'Añadir'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Navigation Buttons bottom */}
      <div id="onboarding_footer_nav" className="w-full max-w-md mx-auto flex flex-col gap-3">
        {step === 4 ? (
          <button
            onClick={handleSkipOrFinish}
            className="w-full py-4 bg-[#00FF00] text-black hover:bg-white font-black uppercase tracking-widest text-sm rounded-2xl flex items-center justify-center gap-2 transition-colors duration-200"
          >
            Listo para empezar <Sparkles size={16} />
          </button>
        ) : (
          <button
            disabled={
              (step === 1 && showCamera) ||
              (step === 2 && (isUsernameUnique !== true || isCheckingUsername)) ||
              (step === 3 && !displayName.trim())
            }
            onClick={handleNextStep}
            className={`w-full py-4 font-black uppercase tracking-widest text-sm rounded-2xl flex items-center justify-center gap-2 transition-all duration-200 ${
              ((step === 1 && showCamera) ||
              (step === 2 && (isUsernameUnique !== true || isCheckingUsername)) ||
              (step === 3 && !displayName.trim()))
                ? 'bg-neutral-900 text-neutral-600 cursor-not-allowed border border-neutral-800'
                : 'bg-[#00FF00] text-black hover:bg-white'
            }`}
          >
            Siguiente <ChevronRight size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
