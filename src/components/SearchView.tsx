import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  Plus, 
  UserCheck, 
  UserMinus, 
  Users, 
  Check, 
  AlertCircle,
  Star
} from 'lucide-react';
import { UserProfile, FriendRequest } from '../types';
import { 
  searchUsers, 
  sendFriendRequest, 
  subscribeToFriendRequests, 
  respondToFriendRequest,
  removeFriend,
  toggleBestFriend
} from '../lib/dbService';

interface SearchViewProps {
  currentUser: UserProfile;
  friends: UserProfile[];
}

export default function SearchView({
  currentUser,
  friends
}: SearchViewProps) {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [searching, setSearching] = useState<boolean>(false);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [sentRequests, setSentRequests] = useState<string[]>([]); // Track sent request receivers

  // 1. Subscribe to incoming friend requests
  useEffect(() => {
    const unsub = subscribeToFriendRequests(currentUser.uid, (data) => {
      setFriendRequests(data);
    });
    return () => unsub();
  }, [currentUser.uid]);

  // 2. Search other users live
  const handleSearchUsers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    try {
      setSearching(true);
      const results = await searchUsers(searchQuery, currentUser.uid);
      
      // Filter out people who are already friends
      const cleanResults = results.filter(
        resUser => !currentUser.friends?.includes(resUser.uid)
      );

      setSearchResults(cleanResults);
    } catch (err) {
      console.error(err);
    } finally {
      setSearching(false);
    }
  };

  // 3. Send Friend Request
  const handleAddFriend = async (targetUser: UserProfile) => {
    try {
      await sendFriendRequest(currentUser, targetUser);
      setSentRequests(prev => [...prev, targetUser.uid]);
      alert(`¡Solicitud de amistad enviada a @${targetUser.username}!`);
    } catch (err) {
      console.error('Error sending friend request:', err);
    }
  };

  // 4. Accept/Decline incoming requests
  const handleAcceptRequest = async (req: FriendRequest) => {
    try {
      await respondToFriendRequest(req, 'accepted');
      alert(`¡Ahora eres amigo de @${req.senderUsername}!`);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeclineRequest = async (req: FriendRequest) => {
    try {
      await respondToFriendRequest(req, 'declined');
    } catch (err) {
      console.error(err);
    }
  };

  // 5. Unfriend
  const handleUnfriend = async (friendId: string) => {
    if (confirm('¿Estás seguro de que quieres eliminar a este amigo? Dejarás de ver sus momentos efímeros.')) {
      try {
        await removeFriend(currentUser.uid, friendId);
        alert('¡Amigo eliminado con éxito!');
      } catch (err) {
        console.error(err);
        alert('Hubo un problema al eliminar al amigo. Por favor, inténtalo de nuevo.');
      }
    }
  };

  return (
    <div id="search_view_container" className="flex-1 flex flex-col max-w-md mx-auto w-full px-4 overflow-y-auto pb-24 font-sans pt-4">
      <h2 className="font-mono text-[10px] text-neutral-500 uppercase tracking-widest mb-4">Buscar & Amigos Cercanos</h2>

      {/* 1. FIND & SEARCH FRIENDS */}
      <div className="bg-neutral-950 rounded-[32px] border border-neutral-900 p-5 mb-6 text-left shadow-2xl">
        <h3 className="font-black text-xs text-[#00FF00] uppercase tracking-wider mb-3 flex items-center gap-1.5">
          <Users size={14} className="text-[#00FF00]" /> Buscar Nuevos Amigos
        </h3>
        
        <form onSubmit={handleSearchUsers} className="flex gap-2 mb-4">
          <input
            type="text"
            placeholder="Buscar por @handle o nombre..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="flex-1 bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00FF00]"
          />
          <button
            type="submit"
            className="p-2 bg-neutral-900 border border-neutral-800 hover:bg-[#00FF00] hover:text-black rounded-xl text-neutral-400 transition-colors"
          >
            <Search size={14} />
          </button>
        </form>

        {searching && <p className="text-xs text-neutral-500 font-mono uppercase">Buscando usuarios...</p>}
        
        {searchResults.length > 0 ? (
          <div className="flex flex-col gap-2.5 max-h-40 overflow-y-auto pr-1">
            {searchResults.map((user) => {
              const requestSent = sentRequests.includes(user.uid);
              return (
                <div key={user.uid} className="flex items-center justify-between p-2 bg-neutral-900/40 rounded-xl border border-neutral-800">
                  <div className="flex items-center gap-2 text-left">
                    <img src={user.photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'} className="w-7 h-7 rounded-full object-cover" />
                    <div>
                      <p className="font-bold text-xs text-white leading-none">{user.displayName}</p>
                      <p className="text-[9px] text-neutral-500 font-mono">@{user.username}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleAddFriend(user)}
                    disabled={requestSent}
                    className="p-1.5 bg-[#00FF00] disabled:bg-neutral-800 text-black disabled:text-neutral-500 rounded-lg hover:bg-white transition-colors"
                  >
                    {requestSent ? <UserCheck size={12} /> : <Plus size={12} />}
                  </button>
                </div>
              );
            })}
          </div>
        ) : searchQuery.trim() && !searching ? (
          <p className="text-[10px] text-neutral-600 font-mono uppercase mt-2">No se encontraron resultados.</p>
        ) : null}
      </div>

      {/* 2. INCOMING FRIEND REQUESTS */}
      {friendRequests.length > 0 && (
        <div className="bg-neutral-950 rounded-[32px] border border-[#00FF00]/30 bg-[#00FF00]/5 p-5 mb-6 text-left shadow-2xl">
          <h3 className="font-black text-xs text-white uppercase tracking-wider mb-3">
            Solicitudes pendientes ({friendRequests.length})
          </h3>
          <div className="flex flex-col gap-3">
            {friendRequests.map((req) => (
              <div key={req.id} className="flex items-center justify-between p-2.5 bg-black/60 border border-neutral-800 rounded-2xl">
                <div className="flex items-center gap-2 text-left">
                  <img src={req.senderPhoto || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'} className="w-8 h-8 rounded-full object-cover" />
                  <div>
                    <p className="font-black text-xs text-white uppercase">{req.senderDisplayName}</p>
                    <p className="text-[9px] text-neutral-500 font-mono">@{req.senderUsername}</p>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => handleAcceptRequest(req)}
                    className="px-3 py-1 bg-[#00FF00] hover:bg-white text-black font-extrabold text-[10px] uppercase tracking-wider rounded-lg transition-colors"
                  >
                    Aceptar
                  </button>
                  <button
                    onClick={() => handleDeclineRequest(req)}
                    className="px-3 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 font-extrabold text-[10px] uppercase tracking-wider rounded-lg transition-colors"
                  >
                    Rechazar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. MANAGE CURRENT CLOSE FRIENDS */}
      <div className="bg-neutral-950 rounded-[32px] border border-neutral-900 p-5 mb-6 text-left shadow-2xl" id="search_friends_panel">
        <h3 className="font-black text-xs text-neutral-400 uppercase tracking-wider mb-3">
          Tus amigos cercanos ({friends.length})
        </h3>
        {friends.length === 0 ? (
          <p className="text-[10px] text-neutral-600 font-mono uppercase">Aún no tienes amigos agregados.</p>
        ) : (
          <div className="flex flex-col gap-2.5 max-h-60 overflow-y-auto pr-1">
            {friends.map((friend) => {
              const isBest = currentUser.bestFriends?.includes(friend.uid) || false;
              return (
                <div key={friend.uid} className="flex items-center justify-between p-2.5 bg-neutral-900/40 rounded-2xl border border-neutral-800/80">
                  <div className="flex items-center gap-2.5 text-left">
                    <img src={friend.photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'} className="w-8 h-8 rounded-full object-cover border border-neutral-800" />
                    <div>
                      <div className="flex items-center gap-1">
                        <p className="font-black text-xs text-white uppercase leading-none">{friend.displayName}</p>
                        {isBest && <span className="text-[10px]" title="Mejor Amigo ⭐">⭐</span>}
                      </div>
                      <p className="text-[9px] text-neutral-500 font-mono leading-none">@{friend.username}</p>
                    </div>
                  </div>
                  
                  <div className="flex gap-1.5">
                    {/* Toggle Best Friend Star icon */}
                    <button
                      onClick={async () => {
                        try {
                          await toggleBestFriend(currentUser.uid, friend.uid, !isBest);
                        } catch (err) {
                          console.error('Error toggling best friend:', err);
                        }
                      }}
                      className={`p-2 rounded-xl transition-all ${
                        isBest 
                          ? 'bg-amber-400/20 text-amber-400 border border-amber-400/30' 
                          : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-500 hover:text-amber-400 border border-neutral-800'
                      }`}
                      title={isBest ? 'Quitar de mejores amigos' : 'Hacer mejor amigo'}
                    >
                      <Star size={12} className={isBest ? 'fill-amber-400' : ''} />
                    </button>

                    {/* Unfriend/Unfollow button */}
                    <button
                      onClick={() => handleUnfriend(friend.uid)}
                      className="p-2 bg-neutral-900 hover:bg-red-500/10 hover:text-red-500 text-neutral-500 border border-neutral-800 rounded-xl transition-colors"
                      title="Dejar de seguir / Eliminar amigo"
                    >
                      <UserMinus size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
