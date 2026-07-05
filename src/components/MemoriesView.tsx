import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calendar, 
  Sparkles, 
  Lock, 
  Share2, 
  Layers, 
  Loader2, 
  RefreshCw, 
  AlertCircle, 
  Trash2, 
  LayoutDashboard, 
  Heart, 
  Eye, 
  Smile 
} from 'lucide-react';
import { Post, UserProfile } from '../types';
import { fetchUserPostHistory, createPost, deletePost } from '../lib/dbService';

interface MemoriesViewProps {
  profile: UserProfile;
  friendsProfiles?: { [uid: string]: UserProfile };
  onPostPublished: () => void;
}

export default function MemoriesView({ 
  profile, 
  friendsProfiles = {}, 
  onPostPublished 
}: MemoriesViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'recuerdos' | 'dashboard'>('recuerdos');
  const [history, setHistory] = useState<Post[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [summary, setSummary] = useState<string>('');
  const [loadingSummary, setLoadingSummary] = useState<boolean>(false);
  
  // Collage states
  const [collageUrl, setCollageUrl] = useState<string>('');
  const [generatingCollage, setGeneratingCollage] = useState<boolean>(false);
  const [publishingCollage, setPublishingCollage] = useState<boolean>(false);
  const [repostingId, setRepostingId] = useState<string | null>(null);

  useEffect(() => {
    loadHistory();
  }, [profile.uid]);

  const loadHistory = async () => {
    try {
      setLoading(true);
      const posts = await fetchUserPostHistory(profile.uid);
      setHistory(posts);
    } catch (err) {
      console.error('Error loading memories:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateSummary = async () => {
    if (history.length === 0) {
      setSummary('No has subido fotos esta semana. Toma una captura para comenzar.');
      return;
    }

    try {
      setLoadingSummary(true);
      const simplifiedPosts = history.slice(0, 10).map(p => ({
        date: p.createdAtStr,
        overlayText: p.overlayText || '',
        viewCount: Object.keys(p.viewsCount || {}).length
      }));

      const response = await fetch('/api/weekly-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ posts: simplifiedPosts })
      });
      if (response.ok) {
        const data = await response.json();
        setSummary(data.summary);
      } else {
        setSummary(`Esta semana subiste ${history.length} fotos. ¡Mantén activa tu racha!`);
      }
    } catch (err) {
      console.error('Error generating weekly summary:', err);
      setSummary('No se pudo conectar con ZixiAI. Inténtalo de nuevo.');
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleGenerateCollage = async () => {
    if (history.length === 0) return;
    try {
      setGeneratingCollage(true);
      const images = history.slice(0, 4).map(p => p.imageUrl);
      
      const response = await fetch('/api/collage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ images })
      });

      if (response.ok) {
        const data = await response.json();
        setCollageUrl(data.collageUrl);
      } else {
        alert('Error al generar el collage en el servidor.');
      }
    } catch (err) {
      console.error('Error creating collage:', err);
    } finally {
      setGeneratingCollage(false);
    }
  };

  const handlePublishCollage = async () => {
    if (!collageUrl) return;
    try {
      setPublishingCollage(true);
      const now = new Date();
      const expiresHours = profile.settings?.expiresDuration || 12;
      const expires = new Date(now.getTime() + expiresHours * 60 * 60 * 1000);

      await createPost({
        uid: profile.uid,
        username: profile.username,
        displayName: profile.displayName,
        userPhoto: profile.photoUrl,
        imageUrl: collageUrl,
        createdAtStr: now.toISOString(),
        expiresAt: expires.toISOString(),
        viewLimit: profile.settings?.maxViews || 1,
        viewsCount: {},
        overlayText: 'MI COLLAGE SEMANAL ⭐',
        overlayFont: 'font-mono tracking-wider text-[#00FF00]',
        isCollage: true
      });

      setCollageUrl('');
      onPostPublished();
    } catch (err) {
      console.error('Error publishing collage:', err);
      alert('Error al compartir collage.');
    } finally {
      setPublishingCollage(false);
    }
  };

  const handleRepostMemory = async (post: Post) => {
    try {
      setRepostingId(post.id);
      const now = new Date();
      const expiresHours = profile.settings?.expiresDuration || 12;
      const expires = new Date(now.getTime() + expiresHours * 60 * 60 * 1000);

      await createPost({
        uid: profile.uid,
        username: profile.username,
        displayName: profile.displayName,
        userPhoto: profile.photoUrl,
        imageUrl: post.imageUrl,
        createdAtStr: now.toISOString(),
        expiresAt: expires.toISOString(),
        viewLimit: profile.settings?.maxViews || 1,
        viewsCount: {},
        overlayText: post.overlayText ? `🔄 Recuerdo: ${post.overlayText}` : '🔄 Recuerdo',
        overlayFont: post.overlayFont || 'font-sans font-black tracking-tight uppercase italic',
        isMemoryRepost: true
      });

      onPostPublished();
    } catch (err) {
      console.error('Error reposting memory:', err);
      alert('Error al republicar el recuerdo.');
    } finally {
      setRepostingId(null);
    }
  };

  const handleDeleteMemory = async (postId: string) => {
    if (confirm('¿Estás seguro de que deseas eliminar este recuerdo de forma permanente? Se borrará de Firestore.')) {
      try {
        await deletePost(postId);
        setHistory(prev => prev.filter(p => p.id !== postId));
      } catch (err) {
        console.error('Error deleting memory:', err);
        alert('No se pudo borrar el recuerdo.');
      }
    }
  };

  const getFriendName = (uid: string) => {
    if (uid === profile.uid) return 'Tú';
    return friendsProfiles[uid]?.displayName || `@${friendsProfiles[uid]?.username || 'amigo'}`;
  };

  const getFriendPhoto = (uid: string) => {
    if (uid === profile.uid) return profile.photoUrl;
    return friendsProfiles[uid]?.photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=100&q=80';
  };

  return (
    <div className="w-full max-w-md mx-auto px-4 pt-4 pb-32 overflow-y-auto h-full" id="otros_view_root">
      
      {/* Upper sub-navigation tabs */}
      <div className="grid grid-cols-2 p-1 bg-neutral-950 rounded-2xl border border-neutral-900 mb-6">
        <button
          onClick={() => setActiveSubTab('recuerdos')}
          className={`py-2.5 rounded-xl text-xs uppercase font-black tracking-wider transition-all flex items-center justify-center gap-1.5 ${
            activeSubTab === 'recuerdos'
              ? 'bg-white text-black font-extrabold shadow-md'
              : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <Calendar size={13} />
          Recuerdos
        </button>
        <button
          onClick={() => setActiveSubTab('dashboard')}
          className={`py-2.5 rounded-xl text-xs uppercase font-black tracking-wider transition-all flex items-center justify-center gap-1.5 ${
            activeSubTab === 'dashboard'
              ? 'bg-white text-black font-extrabold shadow-md'
              : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <LayoutDashboard size={13} />
          Panel Control
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="animate-spin text-[#00FF00]" size={32} />
          <p className="font-mono text-[10px] uppercase text-neutral-500 tracking-wider">Cargando tus momentos...</p>
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {activeSubTab === 'recuerdos' ? (
            
            /* TAB 1: RECUERDOS (Memories View) */
            <motion.div
              key="recuerdos_content"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
              className="space-y-6"
            >
              {/* AI Weekly Summary Card */}
              <div className="bg-neutral-950 border border-neutral-900 rounded-3xl p-5 relative overflow-hidden shadow-xl">
                <div className="absolute -top-3 left-6 bg-black px-3 font-black text-[10px] text-[#00FF00] uppercase tracking-wider flex items-center gap-1 border border-neutral-900 rounded-full">
                  <Sparkles size={10} /> Zixi AI Resumen Semanal
                </div>
                
                <div className="pt-2">
                  {loadingSummary ? (
                    <div className="py-2 flex items-center gap-2 text-xs font-mono text-neutral-500">
                      <Loader2 size={12} className="animate-spin text-[#00FF00]" /> Generando resumen con IA...
                    </div>
                  ) : summary ? (
                    <p className="text-neutral-200 text-sm font-semibold leading-relaxed">
                      "{summary}"
                    </p>
                  ) : (
                    <div className="flex flex-col items-start gap-2.5">
                      <p className="text-neutral-400 text-xs">Obtén un análisis personalizado de tu vibra semanal basado en tus fotos recientes.</p>
                      <button
                        onClick={handleGenerateSummary}
                        className="px-3 py-1.5 bg-[#00FF00] hover:bg-white text-black text-[9px] font-black uppercase tracking-wider rounded-xl transition-all flex items-center gap-1.5 shadow-md"
                      >
                        <Sparkles size={10} />
                        Generar Resumen Semanal
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Collage Creator Widget */}
              {history.length > 0 && (
                <div className="bg-neutral-950 border border-neutral-900 rounded-3xl p-5 shadow-xl space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-black text-xs text-white uppercase tracking-wider flex items-center gap-1.5">
                        <Layers size={14} className="text-[#00FF00]" /> Collage Semanal
                      </h3>
                      <p className="text-[10px] text-neutral-500">Une tus últimas 4 fotos en un Polaroid spread único</p>
                    </div>
                    {!collageUrl && (
                      <button
                        onClick={handleGenerateCollage}
                        disabled={generatingCollage}
                        className="px-3 py-1.5 bg-[#00FF00] hover:bg-white text-black text-[10px] font-black uppercase tracking-wider rounded-xl transition-all flex items-center gap-1 disabled:opacity-50"
                      >
                        {generatingCollage ? <Loader2 size={10} className="animate-spin" /> : <Sparkles size={10} />}
                        Generar
                      </button>
                    )}
                  </div>

                  {collageUrl && (
                    <div className="space-y-3">
                      <div className="aspect-square w-full rounded-2xl overflow-hidden border border-neutral-800 bg-neutral-900 shadow-inner">
                        <img src={collageUrl} alt="Weekly Collage" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={handlePublishCollage}
                          disabled={publishingCollage}
                          className="flex-1 py-3 bg-[#00FF00] hover:bg-white text-black font-black text-xs uppercase tracking-widest rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          {publishingCollage ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />}
                          Publicar collage en Feed
                        </button>
                        <button
                          onClick={() => setCollageUrl('')}
                          className="px-4 py-3 bg-neutral-900 hover:bg-neutral-800 text-white font-black text-xs uppercase tracking-widest rounded-xl transition-colors border border-neutral-800"
                        >
                          Descartar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Grid list of past photos */}
              <div>
                <h3 className="font-black text-xs text-neutral-400 uppercase tracking-widest mb-3 flex items-center gap-1.5">
                  <Lock size={12} /> Tus Fotos Guardadas ({history.length})
                </h3>

                {history.length === 0 ? (
                  <div className="bg-neutral-950 border border-neutral-900 rounded-3xl p-8 text-center space-y-2">
                    <p className="text-neutral-500 text-xs">Aún no has publicado ningún momento.</p>
                    <p className="text-[10px] text-neutral-600 uppercase font-mono">¡Comienza a publicar para acumular recuerdos!</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3" id="memories_grid">
                    {history.map((post) => (
                      <div 
                        key={post.id} 
                        className="relative bg-neutral-950 border border-neutral-900 rounded-2xl overflow-hidden group shadow-md"
                      >
                        <div className="aspect-square w-full relative">
                          <img 
                            src={post.imageUrl} 
                            alt="Memory item" 
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            referrerPolicy="no-referrer"
                          />
                          
                          {/* Optional Overlay Text */}
                          {post.overlayText && (
                            <div className={`absolute w-full px-2 text-center select-none pointer-events-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)] ${(post.overlayPosition || '').replace('left-1/2 -translate-x-1/2', 'inset-x-0') || 'bottom-[15%] inset-x-0'}`}>
                              <span className={`${post.overlayFont || 'font-sans'} text-[10px] font-black text-white break-words block`}>
                                {post.overlayText}
                              </span>
                            </div>
                          )}

                          {/* Repost Trigger */}
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity duration-200 p-2">
                            <button
                              onClick={() => handleRepostMemory(post)}
                              disabled={repostingId !== null}
                              className="px-3 py-2 bg-[#00FF00] hover:bg-white text-black font-black text-[10px] uppercase tracking-wider rounded-xl transition-all flex items-center gap-1 shadow-lg"
                            >
                              {repostingId === post.id ? (
                                <Loader2 size={10} className="animate-spin" />
                              ) : (
                                <RefreshCw size={10} />
                              )}
                              Republicar
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5 flex items-center justify-between border-t border-neutral-900 bg-neutral-950">
                          <span className="font-mono text-[9px] text-neutral-500">
                            {new Date(post.createdAtStr).toLocaleDateString('es-ES', { month: 'short', day: 'numeric' })}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {post.isCollage && (
                              <span className="font-mono text-[8px] bg-[#00FF00]/10 text-[#00FF00] px-1 py-0.5 rounded uppercase tracking-widest border border-[#00FF00]/20">
                                Collage
                              </span>
                            )}
                            {post.isMemoryRepost && (
                              <span className="font-mono text-[8px] bg-neutral-900 text-neutral-400 px-1 py-0.5 rounded uppercase tracking-widest border border-neutral-800">
                                Recuerdo
                              </span>
                            )}
                            <button
                              onClick={() => handleDeleteMemory(post.id)}
                              className="p-1 text-neutral-500 hover:text-red-500 hover:bg-red-500/10 rounded-md transition-colors"
                              title="Eliminar recuerdo"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          ) : (
            
            /* TAB 2: PANEL DE CONTROL (Dashboard) */
            <motion.div
              key="dashboard_content"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
              className="space-y-6"
            >
              <div>
                <h2 className="text-xl font-black uppercase tracking-tight text-white mb-1 flex items-center gap-2">
                  <LayoutDashboard className="text-[#00FF00]" size={20} /> Panel de Control
                </h2>
                <p className="text-xs text-neutral-500 uppercase tracking-widest font-mono">Reacciones e interacción de tus amigos</p>
              </div>

              {history.length === 0 ? (
                <div className="bg-neutral-950 border border-neutral-900 rounded-3xl p-8 text-center space-y-2">
                  <p className="text-neutral-500 text-xs">Aún no hay publicaciones para analizar.</p>
                  <p className="text-[10px] text-neutral-600 uppercase font-mono">Publica fotos y se mostrarán aquí los likes y comentarios de tus amigos.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {history.map((post) => {
                    const reactMap = post.reactions || {};
                    const reactionKeys = Object.keys(reactMap);
                    
                    const photoReactMap = post.photoReactions || {};
                    const photoReactKeys = Object.keys(photoReactMap);
                    
                    const totalViews = Object.keys(post.viewsCount || {}).length + (post.viewedBy?.length || 0);
                    const hasInteractions = reactionKeys.length > 0 || photoReactKeys.length > 0;

                    return (
                      <div 
                        key={post.id} 
                        className="bg-neutral-950 border border-neutral-900 rounded-3xl p-4 flex gap-4 shadow-lg hover:border-neutral-800 transition-all"
                      >
                        {/* Thumbnail of post */}
                        <div className="relative w-20 h-20 rounded-2xl overflow-hidden bg-neutral-900 border border-neutral-850 shrink-0">
                          <img src={post.imageUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          <div className="absolute bottom-1 right-1 bg-black/80 px-1.5 py-0.5 rounded text-[7px] font-mono text-neutral-400">
                            {new Date(post.createdAtStr).toLocaleDateString('es-ES', { month: '2-digit', day: '2-digit' })}
                          </div>
                        </div>

                        {/* Interactions stats */}
                        <div className="flex-1 min-w-0 text-left flex flex-col justify-between py-0.5">
                          <div>
                            <div className="flex items-center gap-3 text-neutral-400 text-[10px] font-mono uppercase tracking-wider mb-2">
                              <span className="flex items-center gap-1">
                                <Eye size={12} className="text-[#00FF00]" /> {totalViews} vistas
                              </span>
                              <span className="flex items-center gap-1">
                                <Heart size={12} className="text-red-500" /> {reactionKeys.length + photoReactKeys.length} reacciones
                              </span>
                            </div>

                            {post.overlayText && (
                              <p className="text-[10px] text-neutral-300 font-mono truncate max-w-xs mb-2 italic">
                                "{post.overlayText}"
                              </p>
                            )}
                          </div>

                          {/* List detail who reacted */}
                          <div className="space-y-2">
                            {hasInteractions ? (
                              <div className="flex flex-wrap gap-2">
                                
                                {/* Standard reactions list */}
                                {reactionKeys.map((uid) => {
                                  const emoji = reactMap[uid];
                                  return (
                                    <div 
                                      key={uid}
                                      className="flex items-center gap-1 bg-neutral-900/60 border border-neutral-850 px-2 py-1 rounded-full text-[9px] font-mono text-white"
                                      title={`${getFriendName(uid)} reaccionó`}
                                    >
                                      <img 
                                        src={getFriendPhoto(uid)} 
                                        className="w-3.5 h-3.5 rounded-full object-cover border border-neutral-800" 
                                      />
                                      <span className="max-w-[60px] truncate">{getFriendName(uid)}</span>
                                      <span className="text-xs">{emoji}</span>
                                    </div>
                                  );
                                })}

                                {/* Photo reactions (RealMojis) */}
                                {photoReactKeys.map((uid) => {
                                  const reactDetail = photoReactMap[uid];
                                  return (
                                    <div 
                                      key={uid}
                                      className="flex items-center gap-1.5 bg-[#00FF00]/5 border border-[#00FF00]/20 px-2 py-1 rounded-full text-[9px] font-mono text-white relative group"
                                      title={`${getFriendName(uid)} subió una foto reacción`}
                                    >
                                      {/* Reaction Face image thumbnail */}
                                      <div className="relative w-4 h-4 rounded-full overflow-hidden border border-[#00FF00]/30 shrink-0">
                                        <img src={reactDetail.imageUrl} className="w-full h-full object-cover" />
                                      </div>
                                      <span className="max-w-[60px] truncate text-neutral-200">{getFriendName(uid)}</span>
                                      <span className="text-xs bg-black/60 px-1 rounded font-sans leading-none">{reactDetail.emoji || '🔥'}</span>

                                      {/* Hover tooltip for full face reaction preview */}
                                      <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block z-50 pointer-events-none">
                                        <div className="bg-neutral-950 border-2 border-[#00FF00] p-1.5 rounded-2xl shadow-2xl">
                                          <img src={reactDetail.imageUrl} className="w-24 h-24 rounded-xl object-cover" />
                                          <p className="text-[8px] text-[#00FF00] text-center mt-1 uppercase font-black">REACCIÓN EN TIEMPO REAL</p>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}

                              </div>
                            ) : (
                              <p className="text-[9px] text-neutral-600 font-mono uppercase tracking-widest">Sin reacciones todavía</p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}

    </div>
  );
}
