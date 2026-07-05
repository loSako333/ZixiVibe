import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Camera, 
  Users, 
  MessageSquare, 
  Settings as SettingsIcon, 
  Search, 
  Flame, 
  Sparkles,
  Chrome,
  AlertCircle,
  Calendar,
  Shield
} from 'lucide-react';
import { 
  getAuth, 
  signInAnonymously, 
  onAuthStateChanged, 
  signOut,
  signInWithPopup,
  GoogleAuthProvider
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc,
  updateDoc,
  onSnapshot, 
  collection, 
  query, 
  where 
} from 'firebase/firestore';

import { auth, db, googleProvider } from './lib/firebase';
import { UserProfile, Post, NotificationItem } from './types';
import { subscribeToFeed, subscribeToUnreadCount, createPost } from './lib/dbService';
// import removed

// Component imports
import OnboardingView from './components/OnboardingView';
import CameraView from './components/CameraView';
import FeedView from './components/FeedView';
import MessagesView from './components/MessagesView';
import SettingsView from './components/SettingsView';
import SearchView from './components/SearchView';
import ZixiAIModal from './components/ZixiAIModal';
import MemoriesView from './components/MemoriesView';
import AudioCallSystem from './components/AudioCallSystem';

// Active view tabs
type AppTab = 'inicio' | 'feed' | 'mensajes' | 'recuerdos';

export default function App() {
  // Clock state
  const [currentTime, setCurrentTime] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      let hours = now.getHours();
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12;
      hours = hours ? hours : 12;
      setCurrentTime(`${String(hours).padStart(2, '0')}:${minutes}${ampm}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 15000);
    return () => clearInterval(interval);
  }, []);

  // Auth and Profile state
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingAuth, setLoadingAuth] = useState<boolean>(true);
  const [needOnboarding, setNeedOnboarding] = useState<boolean>(false);
  const [showLoginLegal, setShowLoginLegal] = useState<boolean>(false);

  // Active UID override for multi-account switching
  const [activeUidOverride, setActiveUidOverride] = useState<string | null>(() => {
    return localStorage.getItem('zixi_active_uid');
  });

  useEffect(() => {
    if (activeUidOverride) {
      localStorage.setItem('zixi_active_uid', activeUidOverride);
    } else {
      localStorage.removeItem('zixi_active_uid');
    }
  }, [activeUidOverride]);

  // Active View navigation
  const [activeTab, setActiveTab] = useState<AppTab>('inicio');
  const [focusingSettings, setFocusingSettings] = useState<boolean>(false);
  const [focusingSearch, setFocusingSearch] = useState<boolean>(false);

  // Core Data models state
  const [posts, setPosts] = useState<Post[]>([]);
  const [friendsProfiles, setFriendsProfiles] = useState<{ [uid: string]: UserProfile }>({});
  const [friendList, setFriendList] = useState<UserProfile[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  // Temporary camera states
  const [isViewOnlyMode, setIsViewOnlyMode] = useState<boolean>(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [showAIModal, setShowAIModal] = useState<boolean>(false);

  // Notification alert toasts
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // ----------------------------------------
  // AUTHENTICATION LISTENER
  // ----------------------------------------
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setLoadingAuth(true);
      if (firebaseUser) {
        setUser(firebaseUser);
        
        // Demo database initialization removed by user request
        
        const activeUid = activeUidOverride || firebaseUser.uid;
        
        // Fetch or subscribe to user profile in Firestore
        const userRef = doc(db, 'users', activeUid);
        const unsubProfile = onSnapshot(userRef, async (docSnap) => {
          if (docSnap.exists()) {
            const profileData = docSnap.data() as UserProfile;
            
            // Clean up old demo friends automatically
            const fakeFriends = ['demo_sofia', 'demo_mateo', 'demo_alex', 'demo_lucia'];
            if (profileData.friends && profileData.friends.some(f => fakeFriends.includes(f))) {
              try {
                const cleanedFriends = profileData.friends.filter(f => !fakeFriends.includes(f));
                await updateDoc(doc(db, 'users', activeUid), { friends: cleanedFriends });
                profileData.friends = cleanedFriends;
              } catch (e) {
                console.error("Failed to clean fake friends", e);
              }
            }
            
            setProfile(profileData);
            setNeedOnboarding(false);
          } else {
            // Need onboarding creation flow
            setProfile(null);
            setNeedOnboarding(true);
          }
          setLoadingAuth(false);
        });

        return () => unsubProfile();
      } else {
        setUser(null);
        setProfile(null);
        setNeedOnboarding(false);
        setLoadingAuth(false);
      }
    });

    return () => unsubscribe();
  }, [activeUidOverride]);

  // ----------------------------------------
  // SYNC FRIENDS AND FEED DATA IN REAL-TIME
  // ----------------------------------------
  useEffect(() => {
    if (!profile) return;

    const friendsUids = profile.friends || [];

    // 1. Subscribe to friends' profiles to show accurate names & photos
    const unsubFriends: (() => void)[] = [];
    const loadedFriends: { [uid: string]: UserProfile } = {};

    if (friendsUids.length > 0) {
      friendsUids.forEach((fUid) => {
        const uRef = doc(db, 'users', fUid);
        const unsub = onSnapshot(uRef, (snap) => {
          if (snap.exists()) {
            const fData = snap.data() as UserProfile;
            loadedFriends[fUid] = fData;
            
            // Sync states
            setFriendsProfiles({ ...loadedFriends });
            setFriendList(Object.values(loadedFriends));
          }
        });
        unsubFriends.push(unsub);
      });
    } else {
      setFriendsProfiles({});
      setFriendList([]);
    }

    // 2. Subscribe to Ephemeral posts Feed
    const unsubFeed = subscribeToFeed(profile.uid, friendsUids, (loadedPosts) => {
      // Filter out posts that are Only Best Friends unless current user is a Best Friend of the author
      const filtered = loadedPosts.filter(post => {
        if (post.uid === profile.uid) return true; // My own posts
        if (!post.onlyBestFriends) return true; // Anyone can see public posts
        
        // If Only Best Friends, check if the author has designated current user as a Best Friend
        const authorProfile = loadedFriends[post.uid] || friendsProfiles[post.uid];
        if (authorProfile && authorProfile.bestFriends?.includes(profile.uid)) {
          return true;
        }
        return false;
      });
      setPosts(filtered);
    });

    // 3. Subscribe to Real-time Unread Message badges
    const unsubUnread = subscribeToUnreadCount(profile.uid, friendsUids, (count) => {
      setUnreadCount(count);
      if (count > 0 && activeTab !== 'mensajes') {
        triggerInAppNotification(
          'Mensaje nuevo',
          'Tienes respuestas privadas sin leer en la sección de mensajes.'
        );
      }
    });

    return () => {
      unsubFriends.forEach(unsub => unsub());
      unsubFeed();
      unsubUnread();
    };
  }, [profile, activeTab]);

  // Helper to trigger stylish popups in-app
  const triggerInAppNotification = (title: string, body: string) => {
    const id = Math.random().toString();
    const newNotify: NotificationItem = {
      id,
      type: 'message',
      title,
      body,
      timestamp: Date.now()
    };
    setNotifications(prev => [newNotify, ...prev].slice(0, 3));
    setTimeout(() => {
      setNotifications(prev => prev.filter(n => n.id !== id));
    }, 4000);
  };

  // ----------------------------------------
  // LOGIN FLOWS (REAL GOOGLE & DEMO CHANNELS)
  // ----------------------------------------
  const handleGoogleSignIn = async () => {
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, googleProvider);
      setActiveUidOverride(null);
    } catch (error: any) {
      console.warn('Google Sign-In popup failed or blocked. Trying fallback...', error);
      // Fallback in case of standard iframe popup block
      alert('El navegador ha bloqueado la ventana emergente de Google.');
    }
  };

  const handleQuickDemoLogin = async (presetUid: string) => {
    try {
      setLoadingAuth(true);
      // Sign in anonymously via Firebase Auth
      const credentials = await signInAnonymously(auth);
      const tempUid = credentials.user.uid;

      // Check if this is one of our preset templates (Sofia, Mateo, Alex)
      const presets: { [key: string]: any } = {
        demo_sofia: {
          username: 'sofia',
          displayName: 'Sofía Valdés',
          photoUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=150&q=80'
        },
        demo_mateo: {
          username: 'mateo',
          displayName: 'Mateo Ortiz',
          photoUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80'
        },
        demo_alex: {
          username: 'alex',
          displayName: 'Alex G.',
          photoUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=150&q=80'
        }
      };

      const selectedPreset = presets[presetUid];

      if (selectedPreset) {
        // Force profile creation under this anonymous account with preset info
        const mockProfile: UserProfile = {
          uid: tempUid,
          email: `${selectedPreset.username}@zixivibe.app`,
          username: `${selectedPreset.username}_dev`,
          displayName: `${selectedPreset.displayName} (Dev)`,
          photoUrl: selectedPreset.photoUrl,
          friends: [], // No fake bots! All clean and genuine.
          streak: 4,
          createdAt: new Date().toISOString(),
          settings: {
            expiresDuration: 12,
            maxViews: 1,
            pushNotifications: { photos: true, messages: true, requests: true },
            privacyRequests: 'anyone'
          }
        };

        // Create or merge user profile document in Firestore
        await setDoc(doc(db, 'users', tempUid), mockProfile);
        setNeedOnboarding(false);
      } else {
        // Brand new demo tester
        setNeedOnboarding(true);
      }
    } catch (err) {
      console.error('Demo Login Error:', err);
      alert('No se pudo iniciar sesión de prueba.');
    } finally {
      setLoadingAuth(false);
    }
  };

  const handleLogout = async () => {
    try {
      localStorage.removeItem('zixi_active_uid');
      localStorage.removeItem('zixi_saved_accounts');
      setActiveUidOverride(null);
      await signOut(auth);
      setProfile(null);
      setUser(null);
      setFocusingSettings(false);
      setFocusingSearch(false);
      setActiveTab('inicio');
    } catch (err) {
      console.error(err);
    }
  };

  // ----------------------------------------
  // POST CAPTURING WORKFLOW
  // ----------------------------------------
  const handlePhotoCaptured = (dataUrl: string) => {
    setCapturedImage(dataUrl);
    setShowAIModal(true); // Open the optional AI feedback step before publishing
  };

  const handlePublishPost = async (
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
  ) => {
    if (!profile || !capturedImage) return;

    try {
      const now = new Date();
      const expiresHours = profile.settings?.expiresDuration || 12;
      const expires = new Date(now.getTime() + expiresHours * 60 * 60 * 1000);

      // 1. Save post photo in Firestore
      await createPost({
        uid: profile.uid,
        username: profile.username,
        displayName: profile.displayName,
        userPhoto: profile.photoUrl,
        imageUrl: capturedImage,
        createdAtStr: now.toISOString(),
        expiresAt: expires.toISOString(),
        viewLimit: profile.settings?.maxViews || 1,
        viewsCount: {},
        overlayText: overlayText || '',
        overlayFont: overlayFont || '',
        overlayPosition: overlayPosition || '',
        onlyBestFriends: onlyBestFriends || false,
        overlayX: overlayX !== undefined ? overlayX : 50,
        overlayY: overlayY !== undefined ? overlayY : 80,
        overlayRotation: overlayRotation !== undefined ? overlayRotation : 0,
        overlaySize: overlaySize !== undefined ? overlaySize : 16,
        overlayBg: overlayBg || 'none',
        overlayRounding: overlayRounding !== undefined ? overlayRounding : 16,
        overlayBorder: overlayBorder || 'none',
        overlayGlow: overlayGlow || 'none'
      });

      // 2. Calculate and increment Streak (racha)
      const lastPostDate = profile.lastPostedDate;
      const todayStr = now.toISOString().split('T')[0];
      let newStreak = profile.streak || 0;

      if (!lastPostDate) {
        newStreak = 1;
      } else {
        const lastDate = new Date(lastPostDate);
        const todayDate = new Date(todayStr);
        const diffDays = Math.floor((todayDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));

        if (diffDays === 1) {
          newStreak += 1; // Success streak day
        } else if (diffDays > 1) {
          newStreak = 1; // Reset streak
        }
        // If diffDays is 0, they already posted today, keep current streak
      }

      await setDoc(doc(db, 'users', profile.uid), {
        streak: newStreak,
        lastPostedDate: todayStr
      }, { merge: true });

      // Clean temporary visual states
      setCapturedImage(null);
      setShowAIModal(false);
      
      // Auto-navigate to Feed to inspect their live photo!
      setActiveTab('feed');
      triggerInAppNotification('Foto publicada', '¡Tu momento efímero ya está visible para tu círculo!');
    } catch (err) {
      console.error('Error uploading post:', err);
      alert('Error publicando el post temporal.');
    }
  };

  return (
    <div className="min-h-screen bg-black text-white selection:bg-[#00FF00] selection:text-black font-sans flex items-center justify-center overflow-hidden">
      
      {/* 1. AUTHENTICATION LOADING SCREEN */}
      {loadingAuth && (
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-neutral-800 border-t-[#00FF00] rounded-full animate-spin" />
          <p className="font-mono text-[10px] uppercase text-neutral-500 tracking-widest">Iniciando ZixiVibe...</p>
        </div>
      )}

      {/* 2. ONBOARDING REQUIRED FLOW */}
      {!loadingAuth && user && needOnboarding && (
        <OnboardingView
          initialEmail={user.email || 'dev@zixivibe.app'}
          initialDisplayName={user.displayName || ''}
          initialPhotoUrl={user.photoURL || ''}
          uid={user.uid}
          onComplete={async (profileData) => {
            setLoadingAuth(true);
            try {
              await setDoc(doc(db, 'users', user.uid), profileData);
              // Ensure they get mutual demo friends populated now that profile exists
              // Removed demo DB call
              setProfile(profileData);
              setNeedOnboarding(false);
            } catch (err) {
              console.error(err);
            } finally {
              setLoadingAuth(false);
            }
          }}
        />
      )}

      {/* 3. SIGN IN / LOGIN SCREEN */}
      {!loadingAuth && !user && (
        <div id="login_container" className="flex flex-col justify-between min-h-screen max-w-md w-full px-6 py-12 text-center relative">
          {/* Subtle noise overlay and top design accents */}
          <div className="absolute inset-0 pointer-events-none opacity-[0.02] bg-[url('data:image/svg+xml,%3Csvg viewBox=%220%22 200 200 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cfilter id=%22noiseFilter%22%3E%3CfeTurbulence type=%22fractalNoise%22 baseFrequency=%220.65%22 numOctaves=%223%22 stitchTiles=%22stitch%22/%3E%3C/filter%3E%3Crect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23noiseFilter)%22/%3E%3C/svg%3E')]" />
          
          {/* Logo header */}
          <div className="mt-12 flex flex-col items-center relative z-10">
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', damping: 15 }}
              className="w-16 h-16 rounded-[24px] bg-[#00FF00] flex items-center justify-center text-black font-black text-3xl shadow-xl shadow-[#00FF00]/10 mb-6"
            >
              Z
            </motion.div>
            <h1 className="text-5xl font-black tracking-tighter uppercase leading-none">ZixiVibe</h1>
            <p className="text-[#00FF00] font-mono text-[10px] uppercase tracking-[0.25em] mt-3 font-black">Red Efímera Dual</p>
          </div>

          {/* Description */}
          <div className="my-auto max-w-xs mx-auto relative z-10">
            <p className="text-neutral-400 text-xs sm:text-sm font-medium leading-relaxed tracking-wide">
              Fotos aleatorias espontáneas al día que duran 12 horas y desaparecen para ti en cuanto las has visto. Doble efímero, cero filtros.
            </p>
          </div>

          {/* Login Channels buttons */}
          <div className="flex flex-col gap-4 w-full relative z-10" id="login_channels">
            
            {/* Real Sign in with Google */}
            <button
              onClick={handleGoogleSignIn}
              className="w-full py-4 bg-white text-black hover:bg-neutral-100 font-black uppercase tracking-widest text-xs rounded-2xl flex items-center justify-center gap-2.5 transition-all shadow-md active:scale-[0.98]"
              id="google_signin_button"
            >
              <Chrome size={16} /> Entrar con Google
            </button>

            {/* Quick Sandbox Channels / Guest Mode has been removed by user request */}
          </div>

          {/* Legal disclaimer and Expandable panel */}
          <div className="mt-8 mb-4 max-w-sm mx-auto w-full relative z-10">
            <div className="bg-neutral-950 rounded-[24px] border border-neutral-900 p-4 text-left shadow-xl">
              <button
                onClick={() => setShowLoginLegal(!showLoginLegal)}
                className="w-full flex items-center justify-between font-black text-[10px] text-neutral-400 uppercase tracking-wider focus:outline-none"
                type="button"
              >
                <span className="flex items-center gap-1.5">
                  <Shield size={12} className="text-[#00FF00]" /> Condiciones y Privacidad
                </span>
                <span className="text-[#00FF00] font-mono text-[8px] uppercase tracking-wider">
                  {showLoginLegal ? '▲ Ocultar' : '▼ Expandir'}
                </span>
              </button>

              <AnimatePresence>
                {showLoginLegal && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="border-t border-neutral-900 mt-3 pt-3 space-y-3 font-mono text-[9px] text-neutral-400 leading-relaxed">
                      <div>
                        <h4 className="font-extrabold text-white uppercase tracking-wider mb-0.5">1. Condiciones de Uso</h4>
                        <p>
                          ZixiVibe es una red social efímera diseñada para fomentar interacciones reales sin filtros. Todo el contenido que publiques (imágenes o textos) desaparecerá tras un periodo estipulado de 12 horas o al alcanzar el límite de vistas configurado. No nos hacemos responsables del contenido subido por terceros. Queda estrictamente prohibido compartir material ofensivo o ilegal.
                        </p>
                      </div>
                      <div>
                        <h4 className="font-extrabold text-white uppercase tracking-wider mb-0.5">2. Política de Privacidad</h4>
                        <p>
                          Tus credenciales de inicio de sesión se utilizan exclusivamente para garantizar un acceso de sesión seguro mediante Firebase Authentication. Tu información no se venderá ni cederá a terceros. Puedes dar de baja tu perfil y borrar todo tu historial con un solo clic mediante el botón "Eliminar cuenta" en el panel de Ajustes.
                        </p>
                      </div>
                      <div className="bg-[#00FF00]/5 border border-[#00FF00]/10 p-2 rounded-xl text-neutral-300">
                        <p className="font-sans font-bold text-[9px] text-center">✓ Al iniciar sesión o usar la app, aceptas plenamente estos acuerdos.</p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            
            <p className="mt-3 text-center text-neutral-600 font-mono text-[8px] uppercase tracking-wider">
              ZixiVibe Network • © {new Date().getFullYear()}
            </p>
          </div>
        </div>
      )}

      {/* 4. MAIN APP CONTAINER (AUTHENTICATED) */}
      {!loadingAuth && user && profile && (
        <div id="app_frame" className="relative flex flex-col md:flex-row justify-between w-full h-screen max-w-md md:max-w-4xl lg:max-w-5xl md:h-[92vh] md:rounded-[40px] md:border md:border-neutral-900 md:shadow-[0_0_100px_rgba(0,0,0,0.85)] bg-black overflow-hidden transition-all duration-300">
          
          {/* Global WebRTC Audio Call Signaling & Overlays */}
          <AudioCallSystem currentUser={profile} />

          {/* SIDEBAR NAVIGATION (Visible only on md: desktop/tablet) */}
          <aside className="hidden md:flex flex-col justify-between w-64 bg-neutral-950 border-r border-neutral-900 p-6 shrink-0 h-full text-left">
            <div className="flex flex-col gap-6">
              {/* Brand Header */}
              <div className="py-2 flex flex-col gap-1 border-b border-neutral-900">
                <span className="font-mono text-[9px] text-[#00FF00] tracking-[0.25em] uppercase font-bold">ZixiVibe Network</span>
                <span className="text-sm font-black tracking-tight text-white flex items-center gap-1.5">
                  <Sparkles size={14} className="text-[#00FF00]" /> {currentTime || 'LIVE'}
                </span>
              </div>

              {/* Navigation Items */}
              <nav className="flex flex-col gap-1.5">
                {/* Inicio / Capturar */}
                <button
                  onClick={() => {
                    setActiveTab('inicio');
                    setFocusingSearch(false);
                    setFocusingSettings(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs uppercase font-black tracking-wider transition-all ${
                    activeTab === 'inicio' && !focusingSearch && !focusingSettings
                      ? 'bg-white text-black'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <Camera size={14} strokeWidth={2.5} />
                  Inicio
                </button>

                {/* Feed */}
                <button
                  onClick={() => {
                    setActiveTab('feed');
                    setFocusingSearch(false);
                    setFocusingSettings(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs uppercase font-black tracking-wider transition-all relative ${
                    activeTab === 'feed' && !focusingSearch && !focusingSettings
                      ? 'bg-white text-black'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <Users size={14} strokeWidth={2.5} />
                  Feed Amigos
                  {posts.length > 0 && activeTab !== 'feed' && (
                    <div className="absolute right-4 w-2 h-2 bg-[#00FF00] rounded-full" />
                  )}
                </button>

                {/* Chats */}
                <button
                  onClick={() => {
                    setActiveTab('mensajes');
                    setFocusingSearch(false);
                    setFocusingSettings(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs uppercase font-black tracking-wider transition-all relative ${
                    activeTab === 'mensajes' && !focusingSearch && !focusingSettings
                      ? 'bg-white text-black'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <MessageSquare size={14} strokeWidth={2.5} />
                  Chats
                  {unreadCount > 0 && (
                    <span className="absolute right-4 bg-red-500 text-white font-mono font-black text-[9px] px-1.5 py-0.5 rounded-full leading-none">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {/* Otros */}
                <button
                  onClick={() => {
                    setActiveTab('recuerdos');
                    setFocusingSearch(false);
                    setFocusingSettings(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs uppercase font-black tracking-wider transition-all ${
                    activeTab === 'recuerdos' && !focusingSearch && !focusingSettings
                      ? 'bg-white text-black'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <Calendar size={14} strokeWidth={2.5} />
                  Otros
                </button>

                {/* Buscar Amigos */}
                <button
                  onClick={() => {
                    setFocusingSearch(true);
                    setFocusingSettings(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs uppercase font-black tracking-wider transition-all ${
                    focusingSearch
                      ? 'bg-white text-black'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <Search size={14} strokeWidth={2.5} />
                  Buscar Amigos
                </button>

                {/* Ajustes */}
                <button
                  onClick={() => {
                    setFocusingSettings(true);
                    setFocusingSearch(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs uppercase font-black tracking-wider transition-all ${
                    focusingSettings
                      ? 'bg-white text-black'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <SettingsIcon size={14} strokeWidth={2.5} />
                  Ajustes
                </button>
              </nav>
            </div>

            {/* Profile bottom summary card */}
            <div className="p-3 bg-neutral-900/40 border border-neutral-900 rounded-2xl flex items-center gap-3">
              <img src={profile.photoUrl} className="w-8 h-8 rounded-full object-cover border border-neutral-800" />
              <div className="overflow-hidden">
                <p className="font-black text-xs text-white truncate">{profile.displayName}</p>
                <p className="text-[9px] text-neutral-500 font-mono truncate">@{profile.username}</p>
              </div>
            </div>
          </aside>

          {/* Main workspace section */}
          <div className="flex-1 flex flex-col h-full overflow-hidden relative">
            
            {/* Upper Nav icons bar */}
            <div id="upper_navigation_bar" className="flex md:hidden justify-between items-center px-4 py-4 z-20">
            {/* Search users */}
            <button
              onClick={() => {
                setFocusingSearch(prev => !prev);
                setFocusingSettings(false);
              }}
              className={`p-3 rounded-2xl transition-colors ${
                focusingSearch ? 'bg-white text-black' : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white'
              }`}
              id="btn_upper_search"
              title="Buscar amigos"
            >
              <Search size={18} strokeWidth={2.5} />
            </button>

            {/* Brand Minimalist Header Text with Clock */}
            <div className="text-xs font-black tracking-[0.2em] uppercase opacity-40 select-none text-white">
              ZixiVibe // {currentTime || 'LIVE'}
            </div>

            {/* Settings (goes to settings view) */}
            <button
              onClick={() => {
                setFocusingSettings(prev => !prev);
                setFocusingSearch(false);
              }}
              className={`p-3 rounded-2xl transition-colors ${
                focusingSettings ? 'bg-white text-black' : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white'
              }`}
              id="btn_upper_settings"
              title="Ajustes"
            >
              <SettingsIcon size={18} strokeWidth={2.5} />
            </button>
          </div>

          {/* Live In-App Push alerts notifications thread */}
          <div className="absolute top-20 left-4 right-4 z-40 flex flex-col gap-2 pointer-events-none">
            <AnimatePresence>
              {notifications.map((notif) => (
                <motion.div
                  key={notif.id}
                  initial={{ opacity: 0, y: -20, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95, y: -10 }}
                  className="bg-neutral-900/95 border border-white/10 backdrop-blur-md p-4 rounded-2xl flex gap-3 shadow-xl pointer-events-auto"
                >
                  <div className="w-8 h-8 rounded-full bg-[#00FF00]/10 flex items-center justify-center border border-[#00FF00]/20 text-[#00FF00] shrink-0">
                    <MessageSquare size={14} />
                  </div>
                  <div className="text-left overflow-hidden">
                    <p className="font-bold text-xs text-white uppercase">{notif.title}</p>
                    <p className="text-[10px] text-neutral-400 leading-snug mt-0.5 truncate">{notif.body}</p>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {/* ACTIVE CONTENT MODULE STAGE */}
          <div className="flex-1 flex flex-col overflow-hidden relative" id="active_stage_screen">
            <AnimatePresence mode="wait">
              {focusingSearch ? (
                // Search screen panel overlay
                <motion.div
                  key="search"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 15 }}
                  transition={{ duration: 0.2 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <SearchView
                    currentUser={profile}
                    friends={friendList}
                  />
                </motion.div>
              ) : focusingSettings ? (
                // Settings screen panel overlay
                <motion.div
                  key="settings"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 15 }}
                  transition={{ duration: 0.2 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <SettingsView
                    currentUser={profile}
                    friends={friendList}
                    onLogout={handleLogout}
                    onProfileUpdate={(updated) => setProfile(updated)}
                    activeUidOverride={activeUidOverride}
                    onSwitchAccount={(uid) => {
                      setActiveUidOverride(uid);
                      setFocusingSettings(false);
                      triggerInAppNotification('Cuenta cambiada', 'Se ha cambiado de cuenta con éxito.');
                    }}
                    onAddGoogleAccount={handleGoogleSignIn}
                  />
                </motion.div>
              ) : (
                // Main Tab navigator content
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  {activeTab === 'inicio' && (
                    <CameraView
                      onCapture={handlePhotoCaptured}
                      isViewOnlyMode={isViewOnlyMode}
                      onSetViewOnlyMode={setIsViewOnlyMode}
                    />
                  )}
                  {activeTab === 'feed' && (
                    <FeedView
                      posts={posts}
                      currentUser={profile}
                      friendsProfiles={friendsProfiles}
                    />
                  )}
                  {activeTab === 'mensajes' && (
                    <MessagesView
                      currentUser={profile}
                      friends={friendList}
                    />
                  )}
                  {activeTab === 'recuerdos' && (
                    <MemoriesView
                      profile={profile}
                      friendsProfiles={friendsProfiles}
                      onPostPublished={() => {
                        setActiveTab('feed');
                        triggerInAppNotification('Recuerdo compartido', '¡Tu recuerdo o collage ha sido compartido en el Feed!');
                      }}
                    />
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* LOWER FLOATING CAPULE PILL NAVIGATION BAR */}
          {!focusingSettings && !focusingSearch && (
            <div id="floating_pill_nav_container" className="absolute bottom-6 left-1/2 transform -translate-x-1/2 w-full max-w-[360px] px-4 z-30 md:hidden">
              <div className="bg-neutral-900/80 backdrop-blur-2xl border border-white/10 rounded-full p-2 flex items-center justify-around shadow-2xl relative">
                
                {/* INICIO TAB button */}
                <button
                  onClick={() => setActiveTab('inicio')}
                  className={`flex items-center transition-all duration-300 ${
                    activeTab === 'inicio' 
                      ? 'px-6 py-3.5 bg-white rounded-full text-black gap-2 font-black text-xs uppercase' 
                      : 'w-12 h-12 rounded-full text-white/40 hover:text-white flex items-center justify-center'
                  }`}
                  id="tab_nav_inicio"
                >
                  <Camera size={18} strokeWidth={activeTab === 'inicio' ? 3 : 2.5} />
                  {activeTab === 'inicio' && (
                    <span className="text-[10px] font-black uppercase tracking-wider">Inicio</span>
                  )}
                </button>

                {/* FEED TAB button */}
                <button
                  onClick={() => setActiveTab('feed')}
                  className={`flex items-center transition-all duration-300 ${
                    activeTab === 'feed' 
                      ? 'px-6 py-3.5 bg-white rounded-full text-black gap-2 font-black text-xs uppercase' 
                      : 'w-12 h-12 rounded-full text-white/40 hover:text-white flex items-center justify-center'
                  }`}
                  id="tab_nav_feed"
                >
                  <div className="relative flex items-center justify-center">
                    <Users size={18} strokeWidth={activeTab === 'feed' ? 3 : 2.5} />
                    {posts.length > 0 && activeTab !== 'feed' && (
                      <div className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-[#00FF00] rounded-full border border-black animate-pulse" />
                    )}
                  </div>
                  {activeTab === 'feed' && (
                    <span className="text-[10px] font-black uppercase tracking-wider">Feed</span>
                  )}
                </button>

                {/* MENSAJES TAB button */}
                <button
                  onClick={() => setActiveTab('mensajes')}
                  className={`flex items-center transition-all duration-300 ${
                    activeTab === 'mensajes' 
                      ? 'px-6 py-3.5 bg-white rounded-full text-black gap-2 font-black text-xs uppercase' 
                      : 'w-12 h-12 rounded-full text-white/40 hover:text-white flex items-center justify-center'
                  }`}
                  id="tab_nav_mensajes"
                >
                  <div className="relative flex items-center justify-center">
                    <MessageSquare size={18} strokeWidth={activeTab === 'mensajes' ? 3 : 2.5} />
                    {unreadCount > 0 && (
                      <div className="absolute -top-1.5 -right-2 bg-red-500 text-white font-mono font-black text-[8px] px-1.5 py-0.5 rounded-full leading-none border border-black">
                        {unreadCount}
                      </div>
                    )}
                  </div>
                  {activeTab === 'mensajes' && (
                    <span className="text-[10px] font-black uppercase tracking-wider">Chats</span>
                  )}
                </button>

                {/* RECUERDOS TAB button */}
                <button
                  onClick={() => setActiveTab('recuerdos')}
                  className={`flex items-center transition-all duration-300 ${
                    activeTab === 'recuerdos' 
                      ? 'px-6 py-3.5 bg-white rounded-full text-black gap-2 font-black text-xs uppercase' 
                      : 'w-12 h-12 rounded-full text-white/40 hover:text-white flex items-center justify-center'
                  }`}
                  id="tab_nav_recuerdos"
                >
                  <Calendar size={18} strokeWidth={activeTab === 'recuerdos' ? 3 : 2.5} />
                  {activeTab === 'recuerdos' && (
                    <span className="text-[10px] font-black uppercase tracking-wider">Otros</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* OPTIONAL PRE-PUBLISH IA FEEDBACK STEP OVERLAY */}
          <AnimatePresence>
            {showAIModal && capturedImage && (
              <ZixiAIModal
                image={capturedImage}
                onPublish={handlePublishPost}
                onRetake={() => {
                  setCapturedImage(null);
                  setShowAIModal(false);
                }}
                onSkip={() => {
                  // Bypass AI check directly to publishing
                  handlePublishPost();
                }}
              />
            )}
          </AnimatePresence>

          </div> {/* Close main workspace section div */}

        </div>
      )}

    </div>
  );
}
