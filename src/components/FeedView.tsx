import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Clock, Eye, Send, Sparkles, Smile, ArrowLeft, MessageCircle, Trash2, Star, Camera, Loader2, UserMinus } from 'lucide-react';
import { Post, UserProfile } from '../types';
import { addPostReaction, markPostAsViewed, sendChatMessage, deletePost, addPostPhotoReaction, removeFriend } from '../lib/dbService';

interface FeedViewProps {
  posts: Post[];
  currentUser: UserProfile;
  friendsProfiles: { [uid: string]: UserProfile };
}

const EMOJI_REACTIONS = ['🔥', '👍', '😂', '😮', '❤️', '💀', '💯', '✨'];

export default function FeedView({
  posts,
  currentUser,
  friendsProfiles
}: FeedViewProps) {
  const [activePost, setActivePost] = useState<Post | null>(null);
  
  // Track posts revealed in the current browser session
  const [sessionRevealed, setSessionRevealed] = useState<Set<string>>(new Set());
  
  // Feed card quick reply text states
  const [cardReplies, setCardReplies] = useState<{ [postId: string]: string }>({});
  const [replyStatus, setReplyStatus] = useState<{ [postId: string]: string }>({});

  // Photo reaction (RealMoji) states
  const [reactingPostId, setReactingPostId] = useState<string | null>(null);
  const [isCapturingReaction, setIsCapturingReaction] = useState<boolean>(false);
  const [reactionStream, setReactionStream] = useState<MediaStream | null>(null);
  const [isSavingReaction, setIsSavingReaction] = useState<boolean>(false);
  const reactionVideoRef = useRef<HTMLVideoElement>(null);

  // Group posts: separate my posts from friends' posts
  const myPosts = posts.filter(p => p.uid === currentUser.uid);
  
  // Sort friends' posts so that posts from Best Friends (marked in currentUser.bestFriends) appear HIGHER (first)
  const friendsPosts = posts
    .filter(p => p.uid !== currentUser.uid)
    .sort((a, b) => {
      const isBestA = currentUser.bestFriends?.includes(a.uid) ? 1 : 0;
      const isBestB = currentUser.bestFriends?.includes(b.uid) ? 1 : 0;
      
      // Sort by Best Friend status first descending, then by timestamp descending
      if (isBestA !== isBestB) {
        return isBestB - isBestA;
      }
      
      const timeA = a.timestamp?.seconds || new Date(a.createdAtStr).getTime() / 1000;
      const timeB = b.timestamp?.seconds || new Date(b.createdAtStr).getTime() / 1000;
      return timeB - timeA;
    });

  // Reveal handler
  const handleRevealPostInline = async (postId: string) => {
    try {
      setSessionRevealed(prev => {
        const next = new Set(prev);
        next.add(postId);
        return next;
      });
      await markPostAsViewed(postId, currentUser.uid);
    } catch (err) {
      console.error('Error revealing post:', err);
    }
  };

  // Close details modal
  const handleCloseActivePost = () => {
    setActivePost(null);
  };

  // Standard reaction directly on card
  const handleReactInline = async (post: Post, emoji: string) => {
    try {
      await addPostReaction(post.id, currentUser.uid, emoji);
      
      // Trigger a quick auto-message to notify friend of reaction
      if (post.uid !== currentUser.uid) {
        await sendChatMessage(
          currentUser.uid,
          post.uid,
          `Reaccionó con ${emoji} a tu foto`,
          { postId: post.id, imageUrl: post.imageUrl }
        );
      }
    } catch (err) {
      console.error('Error adding reaction:', err);
    }
  };

  // RealMoji Camera triggers
  const handleStartReactionCamera = async (postId: string) => {
    try {
      setReactingPostId(postId);
      setIsCapturingReaction(true);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 300, height: 300, facingMode: 'user' }
      });
      setReactionStream(stream);
      setTimeout(() => {
        if (reactionVideoRef.current) {
          reactionVideoRef.current.srcObject = stream;
        }
      }, 100);
    } catch (err) {
      console.error('Error starting reaction camera:', err);
      alert('No se pudo acceder a la cámara frontal para la reacción.');
      setIsCapturingReaction(false);
      setReactingPostId(null);
    }
  };

  const handleCaptureReaction = async () => {
    if (!reactionVideoRef.current || !reactionStream || !reactingPostId) return;
    try {
      setIsSavingReaction(true);
      const canvas = document.createElement('canvas');
      canvas.width = 300;
      canvas.height = 300;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(reactionVideoRef.current, 0, 0, 300, 300);
        const base64Img = canvas.toDataURL('image/jpeg', 0.85);
        
        // Save to Firestore
        await addPostPhotoReaction(reactingPostId, currentUser.uid, base64Img, '🔥');
        
        // Send a direct message alert
        await sendChatMessage(
          currentUser.uid,
          posts.find(p => p.id === reactingPostId)?.uid || currentUser.uid,
          `Salió en foto reaccionando 📸`,
          { postId: reactingPostId, imageUrl: base64Img }
        );

        // Stop stream
        reactionStream.getTracks().forEach(t => t.stop());
        setReactionStream(null);
        setIsCapturingReaction(false);
        setReactingPostId(null);
        alert('¡Foto Reacción (RealMoji) publicada!');
      }
    } catch (err) {
      console.error('Error saving photo reaction:', err);
      alert('No se pudo guardar la foto reacción.');
    } finally {
      setIsSavingReaction(false);
    }
  };

  // Send reply from inline card
  const handleSendReplyInline = async (e: React.FormEvent, post: Post) => {
    e.preventDefault();
    const replyText = cardReplies[post.id];
    if (!replyText || !replyText.trim()) return;

    try {
      setReplyStatus(prev => ({ ...prev, [post.id]: 'Enviando...' }));
      await sendChatMessage(
        currentUser.uid,
        post.uid,
        replyText.trim(),
        {
          postId: post.id,
          imageUrl: post.imageUrl
        }
      );
      setCardReplies(prev => ({ ...prev, [post.id]: '' }));
      setReplyStatus(prev => ({ ...prev, [post.id]: '✓ ¡Enviado!' }));
      setTimeout(() => {
        setReplyStatus(prev => ({ ...prev, [post.id]: '' }));
      }, 1500);
    } catch (err) {
      console.error('Error sending reply:', err);
      setReplyStatus(prev => ({ ...prev, [post.id]: 'Error' }));
    }
  };

  // Helper to format remaining time
  const getRemainingTimeStr = (expiresAtStr: string) => {
    try {
      const expires = new Date(expiresAtStr);
      const now = new Date();
      const diffMs = expires.getTime() - now.getTime();
      if (diffMs <= 0) return 'Expirado';

      const diffMins = Math.floor(diffMs / 60000);
      const hours = Math.floor(diffMins / 60);
      const mins = diffMins % 60;

      if (hours > 0) {
        return `Expira en ${hours}h ${mins}m`;
      }
      return `Expira en ${mins}m`;
    } catch (e) {
      return 'Momento efímero';
    }
  };

  return (
    <div id="feed_view_container" className="flex-1 flex flex-col max-w-md mx-auto w-full px-4 overflow-y-auto pb-24 font-sans">
      
      {/* 1. MY MOMENT HEADER BLOCK */}
      <div className="mb-6 mt-4">
        <h2 className="font-mono text-[10px] text-neutral-500 uppercase tracking-widest mb-3">Tu Momento de hoy</h2>
        {myPosts.length > 0 ? (
          <div className="flex flex-col gap-4 bg-neutral-950 p-4 rounded-3xl border border-neutral-900 shadow-2xl">
            {myPosts.map(post => (
              <div 
                key={post.id} 
                className="flex flex-col gap-3"
                id={`my_post_${post.id}`}
              >
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <img
                      src={post.userPhoto || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=40&q=80'}
                      alt={post.displayName}
                      className="w-7 h-7 rounded-full object-cover border border-neutral-800"
                    />
                    <div className="text-left">
                      <p className="font-black text-xs text-white uppercase tracking-tight leading-none">Tú</p>
                      <p className="text-[9px] text-neutral-500 font-mono leading-none mt-1">Tu foto de hoy</p>
                    </div>
                  </div>
                  <div className="bg-neutral-900 border border-neutral-800 px-2.5 py-1 rounded-full text-neutral-400 font-mono text-[8px] uppercase tracking-wider">
                    {getRemainingTimeStr(post.expiresAt)}
                  </div>
                </div>

                {/* Photo container */}
                <div className="relative w-full aspect-square rounded-[32px] overflow-hidden border-2 border-neutral-800 bg-neutral-900">
                  <img src={post.imageUrl} alt="Tu post" className="w-full h-full object-cover" />
                  
                  {post.overlayText && (
                    <div className={`absolute w-full px-4 text-center select-none pointer-events-none drop-shadow-[0_4px_6px_rgba(0,0,0,0.95)] ${(post.overlayPosition || '').replace('left-1/2 -translate-x-1/2', 'inset-x-0') || 'bottom-[15%] inset-x-0'}`}>
                      <span className={`${post.overlayFont || 'font-sans'} text-sm font-black text-white break-words block`}>
                        {post.overlayText}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between px-1.5 pt-1">
                  <div className="flex items-center gap-1 text-neutral-400">
                    <Eye size={12} className="text-[#00FF00]" />
                    <span className="text-[10px] font-mono uppercase">{post.viewedBy?.length || 0} vistas</span>
                  </div>
                  
                  <button
                    onClick={async (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      try {
                        await deletePost(post.id);
                      } catch (err) {
                        console.error('No se pudo eliminar la foto.', err);
                      }
                    }}
                    className="p-1.5 bg-neutral-900 hover:bg-red-500/10 hover:text-red-500 border border-neutral-800 rounded-xl transition-colors text-neutral-500 flex items-center gap-1 text-[9px] font-mono uppercase"
                  >
                    <Trash2 size={11} /> Borrar
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-neutral-950 p-5 rounded-3xl border border-neutral-900 border-dashed text-center shadow-xl">
            <p className="text-xs text-neutral-400 mb-2">Aún no has compartido tu vibra hoy.</p>
            <p className="text-[10px] text-neutral-600 uppercase tracking-wider font-mono">captura en inicio para revelar el feed</p>
          </div>
        )}
      </div>

      {/* 2. FRIENDS FEED GRID (PHOTO BY PHOTO) */}
      <div>
        <h2 className="font-mono text-[10px] text-neutral-500 uppercase tracking-widest mb-4">Feed de Amigos Cercanos</h2>
        
        {friendsPosts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center bg-neutral-950 rounded-[40px] border border-neutral-900 border-dashed p-6">
            <p className="text-neutral-400 text-sm mb-1">Silencio total en el feed...</p>
            <p className="text-[10px] text-neutral-600 font-mono uppercase tracking-wider">tus amigos aún no han subido fotos hoy</p>
          </div>
        ) : (
          <div className="flex flex-col gap-8" id="friends_feed_grid">
            {friendsPosts.map((post) => {
              const remainingTime = getRemainingTimeStr(post.expiresAt);
              const myViews = post.viewsCount?.[currentUser.uid] || 0;
              const limit = post.viewLimit || 1;
              const viewsRemaining = Math.max(0, limit - myViews);
              
              // Best Friends status
              const isBestFriend = currentUser.bestFriends?.includes(post.uid);

              // Check if post is currently revealed in this session, or already viewed
              // If myViews > 0 and viewsRemaining >= 0, it has been viewed before.
              const isRevealed = sessionRevealed.has(post.id) || myViews > 0;
              const hasNoViewsLeft = viewsRemaining === 0 && !isRevealed;

              // Public Reactions Summary
              const emojiCount = Object.keys(post.reactions || {}).length;
              const photoCount = Object.keys(post.photoReactions || {}).length;
              const totalReactions = emojiCount + photoCount;
              const dominantEmoji = Object.values(post.reactions || {})[0] || '🔥';

              return (
                <div
                  key={post.id}
                  className="w-full bg-neutral-950 rounded-[40px] border border-neutral-900 overflow-hidden flex flex-col p-4 gap-4 shadow-2xl relative"
                  id={`friend_post_card_${post.id}`}
                >
                  {/* Card Header: Profile Info & Expiration */}
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-2.5 text-left">
                      <img
                        src={post.userPhoto || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=40&q=80'}
                        alt={post.displayName}
                        className="w-8 h-8 rounded-full object-cover border border-neutral-800"
                      />
                      <div className="overflow-hidden">
                        <div className="flex items-center gap-1.5">
                          <p className="font-extrabold text-xs text-white uppercase tracking-tight leading-none truncate">{post.displayName}</p>
                          {isBestFriend && (
                            <Star size={10} className="text-amber-400 fill-amber-400" title="Mejor Amigo ⭐" />
                          )}
                        </div>
                        <p className="text-[9px] text-neutral-500 font-mono truncate">@{post.username}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          try {
                            await removeFriend(currentUser.uid, post.uid);
                          } catch (err) {
                            console.error('Error removing friend:', err);
                          }
                        }}
                        className="p-1.5 bg-neutral-900/60 hover:bg-red-500/10 text-neutral-500 hover:text-red-500 border border-neutral-800/60 rounded-xl transition-all"
                        title="Eliminar amigo"
                      >
                        <UserMinus size={11} />
                      </button>
                      <div className="bg-neutral-900 border border-neutral-800 px-2.5 py-1 rounded-full text-neutral-400 font-mono text-[8px] uppercase tracking-wider">
                        {remainingTime}
                      </div>
                    </div>
                  </div>

                  {/* Image Block */}
                  <div className="relative w-full aspect-square rounded-[32px] overflow-hidden bg-neutral-900 border border-neutral-800">
                    {isRevealed ? (
                      <>
                        <img
                          src={post.imageUrl}
                          alt="Moment"
                          className="w-full h-full object-cover"
                        />
                        
                        {/* Custom Text Overlay */}
                        {post.overlayText && (
                          <div 
                            style={{
                              position: 'absolute',
                              left: `${post.overlayX ?? 50}%`,
                              top: `${post.overlayY ?? 80}%`,
                              transform: `translate(-50%, -50%) rotate(${post.overlayRotation ?? 0}deg)`,
                              transformOrigin: 'center center',
                              maxWidth: '90%',
                              width: 'max-content',
                              textAlign: 'center'
                            }}
                            className="select-none pointer-events-none drop-shadow-[0_4px_6px_rgba(0,0,0,0.95)]"
                          >
                            <span 
                              style={{ 
                                fontSize: `${post.overlaySize ?? 14}px`,
                                lineHeight: '1.2',
                                borderRadius: post.overlayRounding !== undefined ? `${post.overlayRounding}px` : undefined,
                                border: post.overlayBorder === 'neon' ? '2px solid #00FF00' 
                                  : post.overlayBorder === 'white' ? '2px solid #FFFFFF' 
                                  : post.overlayBorder === 'dashed' ? '2px dashed rgba(255, 255, 255, 0.4)' 
                                  : post.overlayBorder === 'red' ? '2px solid #FF3B30' 
                                  : post.overlayBorder === 'solid' ? '2px solid rgba(255, 255, 255, 0.15)'
                                  : undefined,
                                boxShadow: post.overlayGlow && post.overlayGlow !== 'none' && post.overlayBg && post.overlayBg !== 'none'
                                  ? `0 0 15px ${post.overlayGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : post.overlayGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)'}`
                                  : undefined,
                                textShadow: post.overlayGlow && post.overlayGlow !== 'none' && (!post.overlayBg || post.overlayBg === 'none')
                                  ? `0 0 8px ${post.overlayGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : post.overlayGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)'}`
                                  : undefined
                              }}
                              className={`
                                ${post.overlayFont || 'font-sans'} 
                                font-black break-words block px-4 py-2
                                ${post.overlayBg === 'dark' ? 'bg-black/80 backdrop-blur-sm border border-white/10 text-white shadow-xl' : ''}
                                ${post.overlayBg === 'light' ? 'bg-white/95 backdrop-blur-sm border border-black/10 text-black shadow-xl' : ''}
                                ${post.overlayBg === 'green' ? 'bg-black/90 border-2 border-[#00FF00] text-[#00FF00] shadow-[0_0_15px_rgba(0,255,0,0.3)]' : ''}
                                ${post.overlayBg === 'translucent' ? 'bg-neutral-900/40 px-5 text-white' : ''}
                                ${!post.overlayBg || post.overlayBg === 'none' ? 'text-white' : ''}
                              `}
                            >
                              {post.overlayText}
                            </span>
                          </div>
                        )}

                        {/* Overlapping circular RealMojis Row */}
                        {post.photoReactions && Object.keys(post.photoReactions).length > 0 && (
                          <div className="absolute bottom-4 left-4 flex -space-x-2.5 overflow-hidden">
                            {Object.entries(post.photoReactions).map(([reactUid, reaction]) => (
                              <div key={reactUid} className="relative w-7 h-7 rounded-full overflow-hidden border-2 border-[#00FF00] bg-black">
                                <img src={reaction.imageUrl} className="w-full h-full object-cover" />
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    ) : hasNoViewsLeft ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-black/80">
                        <div className="w-12 h-12 rounded-full bg-red-950/20 border border-red-500/30 flex items-center justify-center mb-2 text-red-500">
                          <Eye size={20} />
                        </div>
                        <p className="text-xs text-red-400 font-black uppercase tracking-wider">Vistas agotadas</p>
                        <p className="text-[9px] text-neutral-500 uppercase font-mono mt-1">Has alcanzado el límite de {limit} vistas en esta foto</p>
                      </div>
                    ) : (
                      <>
                        {/* Blurred Image Placeholder */}
                        <img
                          src={post.imageUrl}
                          alt="Blurred moment"
                          className="w-full h-full object-cover blur-xl scale-110 opacity-30"
                        />
                        
                        {/* Reveal Overlay Controls */}
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center p-4">
                          <button
                            onClick={() => handleRevealPostInline(post.id)}
                            className="px-5 py-2.5 bg-[#00FF00] hover:bg-white text-black font-black text-[10px] uppercase tracking-widest rounded-full transition-all duration-200 shadow-xl shadow-[#00FF00]/10 flex items-center gap-1.5"
                          >
                            <Eye size={12} /> Revelar foto
                          </button>
                          <span className="font-mono text-[8px] text-neutral-500 uppercase tracking-widest">
                            {limit === 1 ? 'Foto de vista única' : `${viewsRemaining} de ${limit} vistas restantes`}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Reaction panel & Quick Reply if revealed */}
                  {isRevealed && (
                    <div className="flex flex-col gap-3">
                      
                      {/* Emoji quick reactor bar */}
                      <div className="flex items-center justify-between bg-neutral-900/60 px-3 py-1.5 border border-neutral-900 rounded-2xl">
                        <span className="font-mono text-[8px] uppercase tracking-wider text-neutral-500">Reaccionar:</span>
                        <div className="flex gap-1">
                          {EMOJI_REACTIONS.map((emoji) => {
                            const isReacted = post.reactions?.[currentUser.uid] === emoji;
                            return (
                              <button
                                key={emoji}
                                onClick={() => handleReactInline(post, emoji)}
                                className={`p-1.5 text-sm rounded-full hover:bg-neutral-800 active:scale-90 transition-all ${
                                  isReacted ? 'bg-[#00FF00]/20 border border-[#00FF00]/30' : ''
                                }`}
                              >
                                {emoji}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* RealMoji capturing container if camera triggered */}
                      {reactingPostId === post.id && isCapturingReaction && (
                        <div className="w-full bg-neutral-950 p-4 border border-neutral-900 rounded-3xl flex flex-col items-center gap-3">
                          <span className="font-mono text-[9px] text-[#00FF00] font-black uppercase tracking-widest">Foto Reacción Live</span>
                          <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-[#00FF00] bg-black">
                            <video ref={reactionVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
                          </div>
                          <div className="flex gap-2 w-full">
                            <button
                              onClick={handleCaptureReaction}
                              disabled={isSavingReaction}
                              className="flex-1 py-1.5 bg-[#00FF00] hover:bg-white text-black font-black text-[9px] uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-1"
                            >
                              {isSavingReaction ? <Loader2 size={10} className="animate-spin" /> : <Camera size={10} />}
                              Tomar foto
                            </button>
                            <button
                              onClick={() => {
                                if (reactionStream) reactionStream.getTracks().forEach(t => t.stop());
                                setReactionStream(null);
                                setIsCapturingReaction(false);
                                setReactingPostId(null);
                              }}
                              className="px-2 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white font-black text-[9px] uppercase tracking-wider rounded-lg"
                            >
                              Cerrar
                            </button>
                          </div>
                        </div>
                      )}

                      {/* RealMoji Camera triggering button and quick reply */}
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleStartReactionCamera(post.id)}
                          className="p-2.5 bg-neutral-900 hover:bg-[#00FF00]/10 border border-neutral-800 hover:border-[#00FF00]/20 text-neutral-400 hover:text-[#00FF00] rounded-xl transition-all flex items-center justify-center"
                          title="Saca un RealMoji frontal reaccionando"
                        >
                          <Camera size={13} />
                        </button>

                        <form onSubmit={(e) => handleSendReplyInline(e, post)} className="flex-1 flex gap-1.5 relative">
                          <input
                            type="text"
                            placeholder="Responder privadamente..."
                            value={cardReplies[post.id] || ''}
                            onChange={(e) => setCardReplies(prev => ({ ...prev, [post.id]: e.target.value }))}
                            className="flex-1 bg-neutral-900 border border-neutral-800 text-neutral-200 placeholder-neutral-600 px-3 py-1.5 rounded-xl text-[10px] focus:outline-none focus:border-[#00FF00] focus:ring-0 font-medium"
                          />
                          <button
                            type="submit"
                            disabled={!(cardReplies[post.id] || '').trim()}
                            className="px-3 bg-neutral-900 border border-neutral-800 hover:bg-[#00FF00] text-neutral-500 hover:text-black rounded-xl transition-colors"
                          >
                            <Send size={11} />
                          </button>
                        </form>
                      </div>

                      {replyStatus[post.id] && (
                        <p className="text-[9px] font-mono uppercase text-[#00FF00] text-left leading-none mt-1 pl-1.5">{replyStatus[post.id]}</p>
                      )}
                    </div>
                  )}

                  {/* Public reactions summary (No names, click to view full detail) */}
                  <div 
                    onClick={() => setActivePost(post)}
                    className="flex items-center justify-between px-1 border-t border-neutral-900 pt-3"
                  >
                    {totalReactions > 0 ? (
                      <span className="font-mono text-[9px] text-[#00FF00] font-black uppercase tracking-wider cursor-pointer hover:underline flex items-center gap-1">
                        <span>{totalReactions} {totalReactions === 1 ? 'amigo reaccionó' : 'amigos reaccionaron'} {dominantEmoji}</span>
                        <span className="text-[7px] text-neutral-500 font-normal">(ver quién)</span>
                      </span>
                    ) : (
                      <span className="font-mono text-[9px] text-neutral-600 uppercase tracking-wider">Sin reacciones aún</span>
                    )}

                    <span className="text-[8px] font-mono uppercase tracking-wider text-neutral-500 text-right">
                      {limit === 1 ? 'Foto de vista única' : `${viewsRemaining} vistas`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. FULL SCREEN VIEW-ONCE DETAILS SCREEN (MODAL FOR PRIVATE REACTIONS BREAKDOWN) */}
      <AnimatePresence>
        {activePost && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/95 backdrop-blur-md z-50 flex flex-col justify-between font-sans overflow-y-auto"
            id="active_post_fullscreen_overlay"
          >
            {/* Upper Navigation Header */}
            <div className="flex justify-between items-center px-6 py-4 border-b border-neutral-900 bg-black">
              <button
                onClick={handleCloseActivePost}
                className="flex items-center gap-1.5 text-neutral-400 hover:text-white transition-colors"
                id="close_feed_details_btn"
              >
                <ArrowLeft size={18} />
                <span className="font-mono text-xs uppercase tracking-wider">Volver al Feed</span>
              </button>
              <div className="flex items-center gap-1.5 text-neutral-500 font-mono text-[10px] uppercase">
                <Clock size={12} className="text-neutral-400" />
                <span>{getRemainingTimeStr(activePost.expiresAt)}</span>
              </div>
            </div>

            {/* Central Post Detail Content */}
            <div className="flex-1 flex flex-col justify-center items-center p-6 gap-5 max-w-md w-full mx-auto overflow-y-auto">
              
              {/* Profile Card Header */}
              <div className="flex items-center gap-3 w-full">
                <img
                  src={activePost.userPhoto}
                  alt={activePost.displayName}
                  className="w-10 h-10 rounded-full object-cover border border-neutral-800"
                />
                <div className="text-left flex-1">
                  <div className="flex items-center gap-1">
                    <h3 className="font-black text-sm uppercase text-white tracking-tight">{activePost.displayName}</h3>
                    {currentUser.bestFriends?.includes(activePost.uid) && (
                      <Star size={11} className="text-amber-400 fill-amber-400" />
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 font-mono">@{activePost.username}</p>
                </div>
                {activePost.uid !== currentUser.uid && (
                  <div className="bg-amber-500/10 text-amber-500 px-3 py-1 rounded-full border border-amber-500/20 font-mono text-[9px] uppercase tracking-wider">
                    {activePost.viewLimit === 1 ? 'VISTA ÚNICA' : `${Math.max(1, (activePost.viewLimit || 1) - (activePost.viewsCount?.[currentUser.uid] || 0))} Vistas`}
                  </div>
                )}
              </div>

              {/* Core 1:1 Image with overlayText rendered beautifully on top */}
              <div className="relative w-full aspect-square rounded-[48px] overflow-hidden border-4 border-neutral-800 bg-neutral-950 shadow-2xl flex items-center justify-center">
                <img src={activePost.imageUrl} alt="Zixi Moment" className="w-full h-full object-cover" />
                
                {/* Elegant Dynamic Letters Overlay */}
                {activePost.overlayText && (
                  <div 
                    style={{
                      position: 'absolute',
                      left: `${activePost.overlayX ?? 50}%`,
                      top: `${activePost.overlayY ?? 80}%`,
                      transform: `translate(-50%, -50%) rotate(${activePost.overlayRotation ?? 0}deg)`,
                      transformOrigin: 'center center',
                      maxWidth: '90%',
                      width: 'max-content',
                      textAlign: 'center'
                    }}
                    className="select-none pointer-events-none drop-shadow-[0_4px_6px_rgba(0,0,0,0.95)]"
                  >
                    <span 
                      style={{ 
                        fontSize: `${activePost.overlaySize ?? 14}px`,
                        lineHeight: '1.2',
                        borderRadius: activePost.overlayRounding !== undefined ? `${activePost.overlayRounding}px` : undefined,
                        border: activePost.overlayBorder === 'neon' ? '2px solid #00FF00' 
                          : activePost.overlayBorder === 'white' ? '2px solid #FFFFFF' 
                          : activePost.overlayBorder === 'dashed' ? '2px dashed rgba(255, 255, 255, 0.4)' 
                          : activePost.overlayBorder === 'red' ? '2px solid #FF3B30' 
                          : activePost.overlayBorder === 'solid' ? '2px solid rgba(255, 255, 255, 0.15)'
                          : undefined,
                        boxShadow: activePost.overlayGlow && activePost.overlayGlow !== 'none' && activePost.overlayBg && activePost.overlayBg !== 'none'
                          ? `0 0 15px ${activePost.overlayGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : activePost.overlayGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)'}`
                          : undefined,
                        textShadow: activePost.overlayGlow && activePost.overlayGlow !== 'none' && (!activePost.overlayBg || activePost.overlayBg === 'none')
                          ? `0 0 8px ${activePost.overlayGlow === 'neon-glow' ? 'rgba(0, 255, 0, 0.8)' : activePost.overlayGlow === 'red-glow' ? 'rgba(255, 59, 48, 0.8)' : 'rgba(255, 255, 255, 0.8)'}`
                          : undefined
                      }}
                      className={`
                        ${activePost.overlayFont || 'font-sans'} 
                        font-black break-words block px-4 py-2
                        ${activePost.overlayBg === 'dark' ? 'bg-black/80 backdrop-blur-sm border border-white/10 text-white shadow-xl' : ''}
                        ${activePost.overlayBg === 'light' ? 'bg-white/95 backdrop-blur-sm border border-black/10 text-black shadow-xl' : ''}
                        ${activePost.overlayBg === 'green' ? 'bg-black/90 border-2 border-[#00FF00] text-[#00FF00] shadow-[0_0_15px_rgba(0,255,0,0.3)]' : ''}
                        ${activePost.overlayBg === 'translucent' ? 'bg-neutral-900/40 px-5 text-white' : ''}
                        ${!activePost.overlayBg || activePost.overlayBg === 'none' ? 'text-white' : ''}
                      `}
                    >
                      {activePost.overlayText}
                    </span>
                  </div>
                )}
              </div>

              {/* Circular RealMoji selfie reactions widget (Private Detail View) */}
              {activePost.photoReactions && Object.keys(activePost.photoReactions).length > 0 && (
                <div className="w-full bg-neutral-950 p-4 border border-neutral-900 rounded-3xl text-left">
                  <div className="flex items-center gap-1.5 font-bold text-xs text-white uppercase tracking-wider mb-2.5">
                    <Sparkles size={13} className="text-[#00FF00]" /> Foto Reacciones (RealMojis):
                  </div>
                  <div className="flex gap-4 overflow-x-auto pb-1 scrollbar-none">
                    {Object.entries(activePost.photoReactions).map(([reactUid, reaction]) => {
                      const friendProfile = friendsProfiles[reactUid] || { displayName: 'Amigo', username: 'amigo' };
                      const reactObj = reaction as any;
                      return (
                        <div key={reactUid} className="flex flex-col items-center gap-1 flex-none">
                          <div className="relative w-12 h-12 rounded-full overflow-hidden border-2 border-[#00FF00]">
                            <img src={reactObj.imageUrl} alt="selfie reaction" className="w-full h-full object-cover" />
                            {reactObj.emoji && (
                              <span className="absolute bottom-0 right-0 bg-black text-[9px] p-0.5 rounded-full leading-none">
                                {reactObj.emoji}
                              </span>
                            )}
                          </div>
                          <span className="text-[9px] text-neutral-400 font-bold truncate max-w-[60px]">{friendProfile.displayName}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Private detail views & Emoji reactions breakdown */}
              {activePost.uid === currentUser.uid ? (
                <div className="w-full bg-neutral-950 p-4 border border-neutral-900 rounded-3xl text-left">
                  <div className="flex items-center gap-1.5 font-bold text-xs text-white uppercase tracking-wider mb-2">
                    <Eye size={14} className="text-[#00FF00]" /> Amigos que vieron tu foto:
                  </div>
                  {activePost.viewedBy?.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      {activePost.viewedBy.map((viewUid) => {
                        const friendProfile = friendsProfiles[viewUid] || { displayName: 'Amigo', username: 'amigo', photoUrl: '' };
                        return (
                          <div key={viewUid} className="flex items-center gap-2">
                            <img src={friendProfile.photoUrl} className="w-4 h-4 rounded-full" />
                            <span className="text-xs font-semibold text-neutral-300">{friendProfile.displayName}</span>
                            <span className="text-[10px] text-neutral-600 font-mono">@{friendProfile.username}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-500 font-mono uppercase tracking-wider">Nadie lo ha visto todavía.</p>
                  )}

                  {/* Show active reactions breakdown */}
                  {Object.keys(activePost.reactions || {}).length > 0 && (
                    <div className="mt-4 border-t border-neutral-900 pt-3">
                      <div className="font-bold text-xs text-white uppercase tracking-wider mb-2">Reacciones de tus amigos:</div>
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(activePost.reactions).map(([reactUid, emoji]) => {
                          const friendProfile = friendsProfiles[reactUid] || { displayName: 'Amigo' };
                          return (
                            <span key={reactUid} className="bg-neutral-900 px-3 py-1 rounded-full border border-neutral-800 text-xs text-neutral-300">
                              {friendProfile.displayName}: {emoji}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Detail Modal reactions list (View Only) */
                <div className="w-full bg-neutral-950 p-4 border border-neutral-900 rounded-3xl text-left">
                  <div className="font-bold text-xs text-white uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Smile size={14} className="text-[#00FF00]" /> Reacciones Públicas:
                  </div>
                  {Object.keys(activePost.reactions || {}).length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(activePost.reactions).map(([reactUid, emoji]) => {
                        const friendProfile = friendsProfiles[reactUid] || { displayName: 'Amigo' };
                        return (
                          <span key={reactUid} className="bg-neutral-900 px-3 py-1 rounded-full border border-neutral-800 text-xs text-neutral-300">
                            {friendProfile.displayName}: {emoji}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-500 font-mono uppercase tracking-wider">Sin reacciones aún.</p>
                  )}
                </div>
              )}
            </div>

            {/* Footer space */}
            <div className="bg-neutral-950/20 py-3 border-t border-neutral-900 text-center text-[10px] text-neutral-600 uppercase tracking-widest font-mono">
              Detalles del Momento Efímero
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
