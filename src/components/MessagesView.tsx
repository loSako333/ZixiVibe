import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft, 
  Send, 
  Sparkles, 
  AlertCircle, 
  MessageCircle, 
  Clock, 
  Trash2, 
  Eye, 
  Image as ImageIcon, 
  Paperclip,
  Users,
  Star,
  Check,
  User,
  Crown,
  Shield,
  Trash,
  ChevronRight,
  Camera,
  X,
  Edit,
  Save,
  Clock3,
  Phone,
  Video,
  VideoOff
} from 'lucide-react';
import { ChatMessage, UserProfile } from '../types';
import { 
  getConversationId, 
  sendChatMessage, 
  subscribeToMessages, 
  markMessagesAsRead,
  createPost,
  sendAiChatMessage,
  subscribeToFriendGroups,
  sendGroupChatMessage,
  subscribeToGroupMessages,
  FriendGroup,
  toggleBestFriend,
  updateFriendGroupFull,
  subscribeToConversationSettings,
  updateConversationSettings
} from '../lib/dbService';
import { collection, query, orderBy, onSnapshot, doc, deleteDoc, limit, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

interface MessagesViewProps {
  currentUser: UserProfile;
  friends: UserProfile[];
}

// Helper to calculate consecutive day chat streaks
function calculateChatStreak(messages: ChatMessage[]): number {
  if (!messages || messages.length === 0) return 0;
  
  const days = Array.from(new Set(
    messages.map(msg => {
      const date = msg.timestamp?.seconds 
        ? new Date(msg.timestamp.seconds * 1000) 
        : new Date(msg.timestamp);
      return date.toISOString().split('T')[0];
    })
  )).sort((a, b) => b.localeCompare(a)); // sorted from newest to oldest
  
  if (days.length === 0) return 0;
  
  let streak = 0;
  const todayStr = new Date().toISOString().split('T')[0];
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().split('T')[0];
  
  if (days[0] !== todayStr && days[0] !== yesterdayStr) {
    return 0;
  }
  
  streak = 1;
  let currentRefDate = new Date(days[0]);
  
  for (let i = 1; i < days.length; i++) {
    const prevDate = new Date(days[i]);
    const diffTime = currentRefDate.getTime() - prevDate.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 1) {
      streak++;
      currentRefDate = prevDate;
    } else if (diffDays > 1) {
      break; // Streak is broken
    }
  }
  
  return streak >= 3 ? streak : 0;
}

export default function MessagesView({
  currentUser,
  friends
}: MessagesViewProps) {
  const [threadTab, setThreadTab] = useState<'individual' | 'grupos'>('individual');
  const [selectedFriend, setSelectedFriend] = useState<UserProfile | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<FriendGroup | null>(null);
  
  const [groups, setGroups] = useState<FriendGroup[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  
  // Real-time last message tracking
  const [conversations, setConversations] = useState<{ [friendId: string]: ChatMessage | null }>({});
  const [groupLastMessages, setGroupLastMessages] = useState<{ [groupId: string]: ChatMessage | null }>({});
  const [streaks, setStreaks] = useState<{ [friendId: string]: number }>({});

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isAiTyping, setIsAiTyping] = useState<boolean>(false);

  // Real-time current user profile (to sync Best Friends)
  const [currentUserProfile, setCurrentUserProfile] = useState<UserProfile | null>(null);

  // Chat info drawer states
  const [showInfoDrawer, setShowInfoDrawer] = useState<boolean>(false);
  const [infoEphemeralDays, setInfoEphemeralDays] = useState<number>(0);
  const [editingGroupName, setEditingGroupName] = useState<string>('');
  const [editingGroupPhoto, setEditingGroupPhoto] = useState<string>('');
  const [groupMemberProfiles, setGroupMemberProfiles] = useState<UserProfile[]>([]);
  const [isSavingGroup, setIsSavingGroup] = useState<boolean>(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync current user profile in real-time
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'users', currentUser.uid), (snap) => {
      if (snap.exists()) {
        setCurrentUserProfile(snap.data() as UserProfile);
      }
    });
    return () => unsub();
  }, [currentUser.uid]);

  // Sync group member profiles whenever the active group changes
  useEffect(() => {
    if (!selectedGroup) {
      setGroupMemberProfiles([]);
      return;
    }

    // Read full user profiles for group members
    const fetchMemberProfiles = async () => {
      try {
        const profiles: UserProfile[] = [];
        for (const uid of selectedGroup.members) {
          const userRef = doc(db, 'users', uid);
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            profiles.push({ uid: snap.id, ...snap.data() } as UserProfile);
          }
        }
        setGroupMemberProfiles(profiles);
      } catch (err) {
        console.error('Error fetching group member profiles:', err);
      }
    };
    fetchMemberProfiles();
  }, [selectedGroup]);

  // Subscribe to live conversation settings (ephemeral messages)
  useEffect(() => {
    if (!selectedFriend) return;
    const convId = getConversationId(currentUser.uid, selectedFriend.uid);
    const unsub = subscribeToConversationSettings(convId, (settings) => {
      setInfoEphemeralDays(settings.ephemeralDays || 0);
    });
    return () => unsub();
  }, [selectedFriend, currentUser.uid]);

  // Subscribe to live group updates (disappearing messages, admins list, name, photo)
  useEffect(() => {
    if (!selectedGroup) return;
    const unsub = onSnapshot(doc(db, 'friendGroups', selectedGroup.id), (snap) => {
      if (snap.exists()) {
        const data = { id: snap.id, ...snap.data() } as FriendGroup;
        setSelectedGroup(data);
        setInfoEphemeralDays(data.ephemeralDays || 0);
        setEditingGroupName(data.name);
        setEditingGroupPhoto(data.photoUrl || '');
      }
    });
    return () => unsub();
  }, [selectedGroup?.id]);

  const [activeGroupCall, setActiveGroupCall] = useState<any | null>(null);

  // Subscribe to live active group call for selected group
  useEffect(() => {
    if (!selectedGroup) {
      setActiveGroupCall(null);
      return;
    }

    const docRef = doc(db, 'groupCalls', selectedGroup.id);
    const unsub = onSnapshot(docRef, (snap) => {
      if (snap.exists() && snap.data().status === 'active') {
        setActiveGroupCall(snap.data());
      } else {
        setActiveGroupCall(null);
      }
    });

    return () => unsub();
  }, [selectedGroup?.id]);

  // Process selected attachment
  const handleChatFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Por favor, selecciona una imagen válida.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 400;
        canvas.height = 400;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const size = Math.min(img.width, img.height);
          const sx = (img.width - size) / 2;
          const sy = (img.height - size) / 2;
          ctx.drawImage(img, sx, sy, size, size, 0, 0, 400, 400);
          setSelectedImage(canvas.toDataURL('image/jpeg', 0.8));
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleAttachImageClick = () => {
    fileInputRef.current?.click();
  };

  // Subscribe to user groups
  useEffect(() => {
    const unsub = subscribeToFriendGroups(currentUser.uid, (loadedGroups) => {
      setGroups(loadedGroups);
    });
    return () => unsub();
  }, [currentUser.uid]);

  // Subscribe to last 50 messages of each individual conversation
  useEffect(() => {
    if (friends.length === 0) return;

    const unsubs: (() => void)[] = [];

    friends.forEach((friend) => {
      const convId = getConversationId(currentUser.uid, friend.uid);
      
      const q = query(
        collection(db, 'messages', convId, 'messages'),
        orderBy('timestamp', 'desc'),
        limit(50)
      );

      const unsub = onSnapshot(q, (snapshot) => {
        const loadedMsgs: ChatMessage[] = [];
        snapshot.forEach((docSnap) => {
          loadedMsgs.push({ id: docSnap.id, ...docSnap.data() } as ChatMessage);
        });

        // Set latest message
        setConversations(prev => ({
          ...prev,
          [friend.uid]: loadedMsgs[0] || null
        }));

        // Calculate and save streak
        const currentStreak = calculateChatStreak(loadedMsgs);
        setStreaks(prev => ({
          ...prev,
          [friend.uid]: currentStreak
        }));
      });

      unsubs.push(unsub);
    });

    return () => {
      unsubs.forEach(unsub => unsub());
    };
  }, [friends, currentUser.uid]);

  // Subscribe to last message of each group
  useEffect(() => {
    if (groups.length === 0) return;

    const unsubs: (() => void)[] = [];

    groups.forEach((group) => {
      const q = query(
        collection(db, 'messages', group.id, 'messages'),
        orderBy('timestamp', 'desc'),
        limit(1)
      );

      const unsub = onSnapshot(q, (snapshot) => {
        let lastMsg: ChatMessage | null = null;
        snapshot.forEach((docSnap) => {
          lastMsg = { id: docSnap.id, ...docSnap.data() } as ChatMessage;
        });

        setGroupLastMessages(prev => ({
          ...prev,
          [group.id]: lastMsg
        }));
      });

      unsubs.push(unsub);
    });

    return () => {
      unsubs.forEach(unsub => unsub());
    };
  }, [groups]);

  // Subscribe to active messages if a friend conversation is open
  useEffect(() => {
    if (!selectedFriend) {
      if (!selectedGroup) setMessages([]);
      return;
    }

    markMessagesAsRead(currentUser.uid, selectedFriend.uid);

    const unsub = subscribeToMessages(currentUser.uid, selectedFriend.uid, (data) => {
      setMessages(data);
    });

    return () => {
      unsub();
    };
  }, [selectedFriend, currentUser.uid]);

  // Subscribe to active group messages if a group chat is open
  useEffect(() => {
    if (!selectedGroup) {
      if (!selectedFriend) setMessages([]);
      return;
    }

    const unsub = subscribeToGroupMessages(selectedGroup.id, (data) => {
      setMessages(data);
    });

    return () => {
      unsub();
    };
  }, [selectedGroup?.id]);

  // Scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isAiTyping]);

  const handleAiMentionInChat = (convId: string, text: string, img: string | null, targetName: string) => {
    setIsAiTyping(true);

    const formattedHistory = messages.slice(-10).map(m => {
      let senderName = 'Amigo';
      if (m.senderId === currentUser.uid) {
        senderName = currentUser.displayName;
      } else if (m.senderId === 'ZixiAI') {
        senderName = 'ZixiAI';
      } else {
        const found = friends.find(f => f.uid === m.senderId);
        if (found) senderName = found.displayName;
      }

      return {
        sender: senderName,
        text: m.text,
        imageUrl: m.meta?.imageUrl || m.photoRef?.imageUrl || null
      };
    });

    fetch('/api/chat-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        history: formattedHistory,
        newMessage: text.trim(),
        currentImage: img,
        friendName: targetName,
        userName: currentUser.displayName
      })
    })
    .then(async (res) => {
      if (res.ok) {
        const data = await res.json();
        await sendAiChatMessage(convId, data.reply);
      }
    })
    .catch(err => {
      console.error('Error sending @ZixiAI chat query:', err);
    })
    .finally(() => {
      setIsAiTyping(false);
    });
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!selectedFriend && !selectedGroup) || (!inputText.trim() && !selectedImage)) return;

    const currentMsgText = inputText;
    const currentAttachedImg = selectedImage;

    try {
      setIsSending(true);
      setInputText('');
      setSelectedImage(null);

      if (selectedFriend) {
        const convId = getConversationId(currentUser.uid, selectedFriend.uid);
        await sendChatMessage(
          currentUser.uid,
          selectedFriend.uid,
          currentMsgText.trim(),
          currentAttachedImg ? { postId: 'chat_upload', imageUrl: currentAttachedImg } : null
        );

        if (currentMsgText.toLowerCase().includes('@zixiai')) {
          handleAiMentionInChat(convId, currentMsgText, currentAttachedImg, selectedFriend.displayName);
        }
      } else if (selectedGroup) {
        await sendGroupChatMessage(
          selectedGroup.id,
          currentUser.uid,
          currentMsgText.trim(),
          currentAttachedImg ? { postId: 'chat_upload', imageUrl: currentAttachedImg } : null
        );

        if (currentMsgText.toLowerCase().includes('@zixiai')) {
          handleAiMentionInChat(selectedGroup.id, currentMsgText, currentAttachedImg, selectedGroup.name);
        }
      }

    } catch (err) {
      console.error('Error sending message:', err);
    } finally {
      setIsSending(false);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!selectedFriend && !selectedGroup) return;
    try {
      const convId = selectedGroup ? selectedGroup.id : getConversationId(currentUser.uid, selectedFriend!.uid);
      const docRef = doc(db, 'messages', convId, 'messages', messageId);
      await deleteDoc(docRef);
    } catch (err) {
      console.error('Error deleting message:', err);
    }
  };

  const formatTime = (timestamp: any) => {
    if (!timestamp) return '';
    try {
      const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  };

  // ----------------------------------------------------
  // DISAPPEARING MESSAGES FILTER
  // ----------------------------------------------------
  const activeEphemeralDays = selectedGroup 
    ? (selectedGroup.ephemeralDays || 0) 
    : infoEphemeralDays;

  const filteredMessages = messages.filter((msg) => {
    if (activeEphemeralDays === 0) return true;
    
    const msgDate = msg.timestamp?.seconds 
      ? new Date(msg.timestamp.seconds * 1000) 
      : new Date(msg.timestamp);
    
    if (!msgDate || isNaN(msgDate.getTime())) return true;
    
    const diffTime = Date.now() - msgDate.getTime();
    const diffDays = diffTime / (1000 * 60 * 60 * 24);
    
    return diffDays <= activeEphemeralDays;
  });

  // ----------------------------------------------------
  // CHAT INFO DRAWER OPERATIONAL HELPERS
  // ----------------------------------------------------
  const isBestFriend = currentUserProfile?.bestFriends?.includes(selectedFriend?.uid || '') || false;

  const handleToggleBestFriend = async () => {
    if (!selectedFriend) return;
    try {
      const nextState = !isBestFriend;
      await toggleBestFriend(currentUser.uid, selectedFriend.uid, nextState);
    } catch (err) {
      console.error('Error toggling close friend state:', err);
    }
  };

  const handleUpdateEphemeralDays = async (days: number) => {
    try {
      setInfoEphemeralDays(days);
      if (selectedFriend) {
        const convId = getConversationId(currentUser.uid, selectedFriend.uid);
        await updateConversationSettings(convId, days);
      } else if (selectedGroup) {
        await updateFriendGroupFull(selectedGroup.id, { ephemeralDays: days });
      }
    } catch (err) {
      console.error('Error updating ephemeral message settings:', err);
    }
  };

  const handleGroupPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    if (file.size > 3 * 1024 * 1024) {
      alert("La imagen es muy grande. Elige una menor a 3MB.");
      return;
    }
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setEditingGroupPhoto(base64);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveGroupCustomization = async () => {
    if (!selectedGroup) return;
    try {
      setIsSavingGroup(true);
      await updateFriendGroupFull(selectedGroup.id, {
        name: editingGroupName.trim(),
        photoUrl: editingGroupPhoto.trim()
      });
      alert('¡Grupo actualizado con éxito!');
    } catch (err) {
      console.error('Error updating group customizations:', err);
    } finally {
      setIsSavingGroup(false);
    }
  };

  const handlePromoteToAdmin = async (memberUid: string) => {
    if (!selectedGroup) return;
    try {
      const currentAdmins = selectedGroup.admins || [selectedGroup.createdBy];
      if (currentAdmins.includes(memberUid)) return;

      await updateFriendGroupFull(selectedGroup.id, {
        admins: [...currentAdmins, memberUid]
      });
      alert('¡Miembro promovido a Administrador!');
    } catch (err) {
      console.error('Error promoting member:', err);
    }
  };

  const handleKickMember = async (memberUid: string) => {
    if (!selectedGroup) return;
    if (memberUid === currentUser.uid) {
      alert('No puedes echarte a ti mismo. Sal del grupo en su lugar.');
      return;
    }
    const confirmKick = window.confirm('¿Seguro que quieres expulsar a este usuario del grupo?');
    if (!confirmKick) return;

    try {
      const currentMembers = selectedGroup.members;
      const currentAdmins = selectedGroup.admins || [selectedGroup.createdBy];

      await updateFriendGroupFull(selectedGroup.id, {
        members: currentMembers.filter(uid => uid !== memberUid),
        admins: currentAdmins.filter(uid => uid !== memberUid)
      });
      alert('El miembro ha sido expulsado del grupo.');
    } catch (err) {
      console.error('Error kicking user:', err);
    }
  };

  const isCurrentUserAdmin = selectedGroup
    ? (selectedGroup.admins?.includes(currentUser.uid) || selectedGroup.createdBy === currentUser.uid)
    : false;

  return (
    <div id="messages_view_container" className="flex-1 flex flex-col max-w-md mx-auto w-full px-4 overflow-hidden pb-24 md:pb-4 font-sans h-full max-h-full relative">
      <AnimatePresence mode="wait">
        {!selectedFriend && !selectedGroup ? (
          
          /* VIEW A: THREADS / CHATS LIST */
          <motion.div
            key="chats_list"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 flex flex-col pt-4 overflow-y-auto"
            id="messages_threads_list"
          >
            {/* Header / Subtab Selector */}
            <div className="grid grid-cols-2 p-1 bg-neutral-950 border border-neutral-900 rounded-2xl mb-5 shrink-0">
              <button
                onClick={() => setThreadTab('individual')}
                className={`py-2 rounded-xl text-[10px] uppercase font-black tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                  threadTab === 'individual' ? 'bg-white text-black' : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                <MessageCircle size={12} />
                Chats Privados
              </button>
              <button
                onClick={() => setThreadTab('grupos')}
                className={`py-2 rounded-xl text-[10px] uppercase font-black tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                  threadTab === 'grupos' ? 'bg-white text-black' : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                <Users size={12} />
                Grupos de Amigos
              </button>
            </div>

            {threadTab === 'individual' ? (
              /* TAB INDIVIDUAL CHATS */
              friends.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center my-auto">
                  <MessageCircle size={32} className="text-neutral-700 mb-3" />
                  <p className="text-neutral-400 text-sm mb-1">No tienes amigos añadidos</p>
                  <p className="text-[10px] text-neutral-600 uppercase font-mono tracking-wider">agrega amigos en ajustes para chatear</p>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {friends.map((friend) => {
                    const lastMsg = conversations[friend.uid];
                    const hasUnread = lastMsg && !lastMsg.read && lastMsg.senderId === friend.uid;
                    const chatStreak = streaks[friend.uid] || 0;

                    return (
                      <div
                        key={friend.uid}
                        onClick={() => {
                          setSelectedGroup(null);
                          setSelectedFriend(friend);
                          setShowInfoDrawer(false);
                        }}
                        className={`flex items-center justify-between p-4 bg-neutral-950 rounded-[28px] border cursor-pointer hover:border-neutral-700 transition-all ${
                          hasUnread ? 'border-[#00FF00] bg-[#00FF00]/5' : 'border-neutral-900'
                        }`}
                        id={`chat_thread_${friend.username}`}
                      >
                        <div className="flex items-center gap-3 overflow-hidden flex-1">
                          <div className="relative">
                            <img
                              src={friend.photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'}
                              alt={friend.displayName}
                              className="w-11 h-11 rounded-full object-cover border border-neutral-800"
                            />
                            {hasUnread && (
                              <div className="absolute top-0 right-0 w-3 h-3 bg-[#00FF00] border-2 border-black rounded-full" />
                            )}
                          </div>
                          <div className="text-left overflow-hidden flex-1">
                            <div className="flex items-center gap-1.5 justify-between">
                              <div className="flex items-center gap-1.5 overflow-hidden">
                                <span className="font-black text-sm uppercase text-white tracking-tight truncate">{friend.displayName}</span>
                                {chatStreak > 0 && (
                                  <span className="text-amber-500 font-black flex items-center gap-0.5 text-xs animate-pulse" title={`Racha de chat de ${chatStreak} días! 🔥`}>
                                    🔥 {chatStreak}
                                  </span>
                                )}
                              </div>
                              {lastMsg && (
                                <span className="text-[9px] text-neutral-600 font-mono flex-none">
                                  {formatTime(lastMsg.timestamp)}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-neutral-400 truncate mt-0.5">
                              {lastMsg ? (
                                lastMsg.senderId === currentUser.uid ? `Tú: ${lastMsg.text}` : lastMsg.text
                              ) : (
                                <span className="text-neutral-600 italic font-mono uppercase tracking-wider text-[9px]">Sin mensajes todavía</span>
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              /* TAB GROUP CHATS */
              groups.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center my-auto">
                  <Users size={32} className="text-neutral-700 mb-3" />
                  <p className="text-neutral-400 text-sm mb-1">Aún no tienes grupos creados</p>
                  <p className="text-[10px] text-neutral-600 uppercase font-mono tracking-wider max-w-[280px] mx-auto">
                    Ve a Ajustes para crear grupos con tus mejores amigos y chatear todos juntos.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {groups.map((group) => {
                    const lastMsg = groupLastMessages[group.id];
                    let lastMsgText = '';
                    let senderDisplay = '';

                    if (lastMsg) {
                      if (lastMsg.senderId === currentUser.uid) {
                        senderDisplay = 'Tú';
                      } else if (lastMsg.senderId === 'ZixiAI') {
                        senderDisplay = '🤖 ZixiAI';
                      } else {
                        const found = friends.find(f => f.uid === lastMsg.senderId);
                        senderDisplay = found ? found.displayName : 'Alguien';
                      }
                      lastMsgText = `${senderDisplay}: ${lastMsg.text}`;
                    }

                    return (
                      <div
                        key={group.id}
                        onClick={() => {
                          setSelectedFriend(null);
                          setSelectedGroup(group);
                          setShowInfoDrawer(false);
                          setEditingGroupName(group.name);
                          setEditingGroupPhoto(group.photoUrl || '');
                        }}
                        className="flex items-center justify-between p-4 bg-neutral-950 rounded-[28px] border border-neutral-900 cursor-pointer hover:border-neutral-700 transition-all"
                        id={`group_thread_${group.id}`}
                      >
                        <div className="flex items-center gap-3 overflow-hidden flex-1">
                          {group.photoUrl ? (
                            <img src={group.photoUrl} className="w-11 h-11 rounded-full object-cover border border-neutral-800 shrink-0" />
                          ) : (
                            <div className="w-11 h-11 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center text-[#00FF00] shrink-0">
                              <Users size={20} />
                            </div>
                          )}
                          <div className="text-left overflow-hidden flex-1">
                            <div className="flex items-center gap-1.5 justify-between">
                              <span className="font-black text-sm uppercase text-white tracking-tight truncate">
                                {group.name}
                              </span>
                              {lastMsg && (
                                <span className="text-[9px] text-neutral-600 font-mono flex-none">
                                  {formatTime(lastMsg.timestamp)}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-neutral-400 truncate mt-0.5">
                              {lastMsg ? (
                                lastMsgText
                              ) : (
                                <span className="text-neutral-600 italic font-mono uppercase tracking-wider text-[9px]">Sin actividad en el grupo</span>
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </motion.div>
        ) : (
          
          /* VIEW B: ACTIVE CHAT ROOM CONVERSATION */
          <motion.div
            key="chat_room"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="flex-1 flex flex-col h-full overflow-hidden"
            id="active_chat_room"
          >
            {/* Header top bar (touch header details to open drawer info) */}
            <div 
              onClick={() => setShowInfoDrawer(true)}
              className="flex items-center gap-3 py-3 border-b border-neutral-900 mb-2 cursor-pointer hover:bg-neutral-900/40 px-2 rounded-2xl transition-all"
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedFriend(null);
                  setSelectedGroup(null);
                  setShowInfoDrawer(false);
                }}
                className="p-1 hover:bg-neutral-900 rounded-full text-neutral-400 hover:text-white transition-colors"
                id="back_to_chats_list_btn"
              >
                <ArrowLeft size={18} />
              </button>
              
              {selectedFriend ? (
                <img
                  src={selectedFriend.photoUrl}
                  alt={selectedFriend.displayName}
                  className="w-8 h-8 rounded-full object-cover"
                />
              ) : selectedGroup?.photoUrl ? (
                <img
                  src={selectedGroup.photoUrl}
                  alt={selectedGroup.name}
                  className="w-8 h-8 rounded-full object-cover border border-neutral-800"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center text-[#00FF00]">
                  <Users size={14} />
                </div>
              )}

              <div className="text-left flex-1 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-black text-xs uppercase text-white tracking-tight">
                      {selectedFriend ? selectedFriend.displayName : selectedGroup?.name}
                    </h3>
                    {selectedFriend && (streaks[selectedFriend.uid] || 0) > 0 && (
                      <span className="text-amber-500 font-extrabold flex items-center gap-0.5 text-xs animate-pulse">
                        🔥 {streaks[selectedFriend.uid]}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-neutral-500 font-mono leading-none">
                    {selectedFriend ? `@${selectedFriend.username}` : `${selectedGroup?.members.length} miembros`}
                  </p>
                </div>
                
                <div className="flex items-center gap-2 shrink-0">
                  {/* Call Buttons for WebRTC */}
                  {selectedFriend && (
                    <div className="flex items-center gap-1.5">
                      {/* Audio Call */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          window.dispatchEvent(new CustomEvent('start-zixi-call', { detail: { friend: selectedFriend, isVideo: false } }));
                        }}
                        className="p-2.5 bg-[#00FF00]/10 hover:bg-[#00FF00]/20 border border-[#00FF00]/25 rounded-2xl text-[#00FF00] hover:text-[#00FF00] transition-all flex items-center justify-center cursor-pointer shadow-sm active:scale-95"
                        id="call_friend_header_btn"
                        title={`Llamada de voz a ${selectedFriend.displayName}`}
                      >
                        <Phone size={14} className="fill-[#00FF00]/10" />
                      </button>

                      {/* Video Call */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          window.dispatchEvent(new CustomEvent('start-zixi-call', { detail: { friend: selectedFriend, isVideo: true } }));
                        }}
                        className="p-2.5 bg-[#00FF00]/10 hover:bg-[#00FF00]/20 border border-[#00FF00]/25 rounded-2xl text-[#00FF00] hover:text-[#00FF00] transition-all flex items-center justify-center cursor-pointer shadow-sm active:scale-95"
                        id="video_call_friend_header_btn"
                        title={`Videollamada a ${selectedFriend.displayName}`}
                      >
                        <Video size={14} />
                      </button>
                    </div>
                  )}

                  {selectedGroup && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        window.dispatchEvent(new CustomEvent('start-zixi-group-call', { detail: { group: selectedGroup } }));
                      }}
                      className="p-2.5 bg-[#00FF00]/10 hover:bg-[#00FF00]/20 border border-[#00FF00]/25 rounded-2xl text-[#00FF00] hover:text-[#00FF00] transition-all flex items-center justify-center cursor-pointer shadow-sm active:scale-95"
                      id="group_call_header_btn"
                      title={`Llamada grupal en ${selectedGroup.name}`}
                    >
                      <Video size={14} />
                    </button>
                  )}

                  {/* Visual Ephemeral Status Indicator */}
                  {activeEphemeralDays > 0 && (
                    <div className="bg-amber-500/10 text-amber-500 px-2.5 py-1 rounded-full border border-amber-500/25 font-mono text-[8px] uppercase tracking-wider flex items-center gap-1 shrink-0">
                      <Clock3 size={10} /> Disparidad {activeEphemeralDays}d
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Messages Scroll List */}
            <div className="flex-1 overflow-y-auto pr-1 py-3 flex flex-col gap-3">
              {activeGroupCall && (
                <div className="bg-[#00FF00]/10 border border-[#00FF00]/30 p-3 rounded-2xl flex items-center justify-between mb-2 text-left animate-fadeIn">
                  <div className="flex items-center gap-2.5">
                    <div className="w-2 h-2 bg-red-500 rounded-full animate-ping shrink-0" />
                    <div>
                      <h4 className="font-black text-[10px] text-white uppercase tracking-wider">Llamada Grupal Activa</h4>
                      <p className="text-[8px] text-neutral-400 font-mono leading-none mt-0.5">
                        Iniciada por {activeGroupCall.hostName}. {activeGroupCall.participants?.length || 0}/5 participantes.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('join-zixi-group-call', { detail: { groupId: selectedGroup?.id } }));
                    }}
                    className="px-3 py-1.5 bg-[#00FF00] hover:bg-white text-black font-black text-[8px] uppercase tracking-wider rounded-xl transition-all"
                  >
                    Unirse
                  </button>
                </div>
              )}
              {filteredMessages.length === 0 ? (
                <div className="my-auto flex flex-col items-center justify-center text-center p-8">
                  <div className="w-10 h-10 rounded-full bg-neutral-950 border border-neutral-900 flex items-center justify-center mb-2">
                    <Sparkles size={16} className="text-[#00FF00]" />
                  </div>
                  <p className="text-neutral-500 text-xs">
                    {selectedFriend 
                      ? `Empieza una conversación privada con ${selectedFriend.displayName}.`
                      : `Este es el comienzo del chat del grupo "${selectedGroup?.name}".`
                    }
                  </p>
                  <p className="text-[9px] text-neutral-700 uppercase font-mono tracking-wider mt-1">
                    Menciona a @ZixiAI para invocar a la Inteligencia Artificial
                  </p>
                </div>
              ) : (
                filteredMessages.map((msg) => {
                  const isMe = msg.senderId === currentUser.uid;
                  
                  // For group chats, find sender details
                  let senderName = '';
                  let senderPhoto = '';
                  if (selectedGroup && !isMe && msg.senderId !== 'ZixiAI') {
                    const found = friends.find(f => f.uid === msg.senderId);
                    senderName = found ? found.displayName : 'Alguien';
                    senderPhoto = found ? found.photoUrl : '';
                  }

                  return (
                    <div 
                      key={msg.id} 
                      className={`flex flex-col max-w-[80%] ${isMe ? 'self-end items-end' : 'self-start items-start'}`}
                    >
                      {/* Group chat sender photo and name */}
                      {selectedGroup && !isMe && msg.senderId !== 'ZixiAI' && (
                        <div className="flex items-center gap-1.5 mb-1 px-1">
                          {senderPhoto ? (
                            <img src={senderPhoto} className="w-4 h-4 rounded-full object-cover border border-neutral-800" />
                          ) : (
                            <div className="w-4 h-4 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center text-[8px] font-bold text-neutral-400">?</div>
                          )}
                          <span className="font-mono text-[8px] text-neutral-500 uppercase tracking-wider">{senderName}</span>
                        </div>
                      )}

                      {/* Optional Post Photo Reference or Custom Chat Uploaded Image */}
                      {(msg.meta?.imageUrl || msg.photoRef?.imageUrl) && (
                        <div className="relative w-40 aspect-square rounded-2xl overflow-hidden mb-1.5 border border-neutral-800 group shadow-lg">
                          <img 
                            src={msg.meta?.imageUrl || msg.photoRef?.imageUrl} 
                            className="w-full h-full object-cover" 
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 flex items-center justify-between opacity-100 group-hover:opacity-100 transition-opacity">
                            <span className="text-[7px] font-mono uppercase bg-black/50 px-1.5 py-0.5 rounded text-neutral-300">
                              {msg.meta?.imageUrl ? 'Respuesta' : 'Foto compartida'}
                            </span>
                            
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                try {
                                  const imgUrl = msg.meta?.imageUrl || msg.photoRef?.imageUrl;
                                  if (!imgUrl) return;
                                  
                                  const now = new Date();
                                  const expiresHours = currentUser.settings?.expiresDuration || 12;
                                  const expires = new Date(now.getTime() + expiresHours * 60 * 60 * 1000);
                                  
                                  await createPost({
                                    uid: currentUser.uid,
                                    username: currentUser.username,
                                    displayName: currentUser.displayName,
                                    userPhoto: currentUser.photoUrl,
                                    imageUrl: imgUrl,
                                    createdAtStr: now.toISOString(),
                                    expiresAt: expires.toISOString(),
                                    viewLimit: currentUser.settings?.maxViews || 1,
                                    viewsCount: {},
                                    overlayText: 'Compartido desde chat 💬',
                                    overlayFont: 'font-mono',
                                    overlayPosition: 'bottom-[15%] inset-x-0',
                                    onlyBestFriends: false
                                  });
                                  alert('¡Imagen del chat publicada en el Feed de tus amigos!');
                                } catch (err) {
                                  console.error('Error creating post from chat:', err);
                                  alert('Ocurrió un error al intentar crear el post.');
                                }
                              }}
                              className="px-2 py-1 bg-[#00FF00] hover:bg-white text-black font-black text-[8px] uppercase tracking-wider rounded-lg transition-all shadow-md transform hover:scale-105"
                            >
                              Publicar en Feed
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="flex gap-1.5 items-end group">
                        {isMe && (
                          <button
                            onClick={() => handleDeleteMessage(msg.id)}
                            className="opacity-0 group-hover:opacity-100 p-1 bg-neutral-900 hover:bg-red-500/10 text-neutral-600 hover:text-red-500 rounded transition-all cursor-pointer"
                            title="Borrar mensaje"
                          >
                            <Trash2 size={10} />
                          </button>
                        )}
                        <div 
                          className={`px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-left ${
                            isMe 
                              ? 'bg-neutral-900 text-neutral-100 rounded-br-none' 
                              : msg.senderId === 'ZixiAI'
                              ? 'bg-[#00FF00]/10 border border-[#00FF00]/30 text-[#00FF00] rounded-bl-none shadow-[0_0_12px_rgba(0,255,0,0.1)]'
                              : 'bg-white text-black rounded-bl-none'
                          }`}
                        >
                          {msg.senderId === 'ZixiAI' && (
                            <span className="block text-[8px] font-black uppercase text-[#00FF00] tracking-wider mb-0.5">🤖 ZixiAI</span>
                          )}
                          {msg.text && <p>{msg.text}</p>}
                          <span className={`block text-[7px] text-right mt-1 font-mono ${isMe ? 'text-neutral-500' : msg.senderId === 'ZixiAI' ? 'text-[#00FF00]/60' : 'text-neutral-400'}`}>
                            {formatTime(msg.timestamp)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              {isAiTyping && (
                <div className="self-start flex flex-col items-start max-w-[80%] animate-pulse">
                  <div className="bg-[#00FF00]/5 border border-[#00FF00]/20 px-3.5 py-2.5 rounded-2xl rounded-bl-none flex items-center gap-2">
                    <span className="w-1.5 h-1.5 bg-[#00FF00] rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 bg-[#00FF00] rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 bg-[#00FF00] rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    <span className="font-mono text-[9px] text-[#00FF00]/80 uppercase ml-1">ZixiAI está pensando...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Selected image attachment preview badge */}
            {selectedImage && (
              <div className="flex items-center gap-2 p-2 bg-neutral-950 border border-neutral-900 rounded-xl mb-1.5 animate-fadeIn">
                <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-neutral-850">
                  <img src={selectedImage} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 text-left">
                  <p className="text-[10px] font-bold text-white uppercase tracking-tight">Imagen lista para enviar</p>
                  <p className="text-[8px] text-neutral-500 font-mono">Se enviará junto a tu mensaje</p>
                </div>
                <button
                  onClick={() => setSelectedImage(null)}
                  className="p-1 text-neutral-500 hover:text-red-500 hover:bg-neutral-900 rounded-lg transition-all"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            )}

            {/* Mention @ZixiAI suggestion pill */}
            {inputText.includes('@') && !inputText.toLowerCase().includes('@zixiai') && (
              <div className="flex justify-start px-1 py-1 bg-black animate-fadeIn">
                <button
                  type="button"
                  onClick={() => {
                    setInputText(prev => {
                      if (prev.endsWith('@')) {
                        return prev + 'ZixiAI ';
                      } else {
                        const lastIdx = prev.lastIndexOf('@');
                        return prev.substring(0, lastIdx) + '@ZixiAI ';
                      }
                    });
                  }}
                  className="flex items-center gap-1.5 bg-[#00FF00]/15 hover:bg-[#00FF00]/25 border border-[#00FF00]/35 px-3 py-1.5 rounded-full text-[10px] font-black uppercase text-[#00FF00] tracking-wider transition-all"
                >
                  <Sparkles size={10} />
                  Mencionar a ZixiAI
                </button>
              </div>
            )}

            {/* Direct message text area input block */}
            <form onSubmit={handleSendMessage} className="flex gap-2 py-2 border-t border-neutral-900 bg-black items-center">
              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                onChange={handleChatFileChange}
                className="hidden"
              />
              
              <button
                type="button"
                onClick={handleAttachImageClick}
                className={`p-3 bg-neutral-950 border border-neutral-900 text-neutral-400 hover:text-[#00FF00] hover:border-neutral-800 rounded-2xl transition-all ${
                  selectedImage ? 'text-[#00FF00] border-[#00FF00]/30 bg-[#00FF00]/5' : ''
                }`}
                title="Adjuntar imagen"
              >
                <ImageIcon size={14} />
              </button>

              <input
                type="text"
                placeholder={selectedImage ? "Añadir un comentario opcional..." : "Escribe un mensaje..."}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={isSending}
                className="flex-1 bg-neutral-950 border border-neutral-900 text-neutral-200 placeholder-neutral-600 px-4 py-3 rounded-2xl text-xs font-semibold focus:outline-none focus:border-[#00FF00] focus:ring-0"
              />
              
              <button
                type="submit"
                disabled={(!inputText.trim() && !selectedImage) || isSending}
                className="p-3 bg-[#00FF00] hover:bg-white text-black disabled:bg-neutral-900 disabled:text-neutral-700 rounded-2xl transition-colors"
              >
                <Send size={14} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================================================== */}
      {/* WHATSAPP-STYLE CHAT INFO DRAWER OVERLAY */}
      {/* ==================================================== */}
      <AnimatePresence>
        {showInfoDrawer && (selectedFriend || selectedGroup) && (
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 24, stiffness: 220 }}
            className="absolute inset-y-0 right-0 w-full bg-black z-50 flex flex-col border-l border-neutral-900 shadow-2xl overflow-hidden"
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between p-4 border-b border-neutral-900 bg-neutral-950 shrink-0">
              <span className="font-mono text-[10px] uppercase tracking-widest text-neutral-400">Información del Chat</span>
              <button
                onClick={() => setShowInfoDrawer(false)}
                className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-full transition-all"
              >
                <X size={15} />
              </button>
            </div>

            {/* Drawer Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6 scrollbar-thin">
              
              {/* Profile Card section */}
              <div className="flex flex-col items-center text-center space-y-3 p-4 bg-neutral-950 rounded-3xl border border-neutral-900">
                {selectedFriend ? (
                  <>
                    <img
                      src={selectedFriend.photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'}
                      alt={selectedFriend.displayName}
                      className="w-20 h-20 rounded-full object-cover border-2 border-neutral-800"
                    />
                    <div>
                      <h4 className="font-black text-base uppercase text-white tracking-tight">{selectedFriend.displayName}</h4>
                      <p className="text-xs text-neutral-500 font-mono">@{selectedFriend.username}</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="relative">
                      {editingGroupPhoto ? (
                        <img
                          src={editingGroupPhoto}
                          alt={selectedGroup?.name}
                          className="w-20 h-20 rounded-full object-cover border-2 border-neutral-800"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center text-[#00FF00]">
                          <Users size={32} />
                        </div>
                      )}
                    </div>
                    
                    {/* Admin group name/photo customization */}
                    {isCurrentUserAdmin ? (
                      <div className="w-full space-y-3.5 text-left mt-2 border-t border-neutral-900 pt-3">
                        <div>
                          <label className="block text-[8px] font-mono text-neutral-500 uppercase tracking-wider mb-1">Nombre del Grupo:</label>
                          <input
                            type="text"
                            value={editingGroupName}
                            onChange={(e) => setEditingGroupName(e.target.value)}
                            className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00FF00]"
                          />
                        </div>
                         <div>
                          <label className="block text-[8px] font-mono text-neutral-500 uppercase tracking-wider mb-1">Foto del Grupo:</label>
                          <div className="flex items-center gap-3">
                            <label className="flex-1 text-[9px] font-black uppercase bg-neutral-900 hover:bg-[#00FF00] hover:text-black border border-neutral-800 px-3 py-2 rounded-xl cursor-pointer text-white text-center transition-all">
                              Elegir Foto Real
                              <input 
                                type="file" 
                                accept="image/*" 
                                className="hidden" 
                                onChange={handleGroupPhotoChange} 
                              />
                            </label>
                            {editingGroupPhoto && (
                              <button
                                type="button"
                                onClick={() => setEditingGroupPhoto('')}
                                className="px-2.5 py-2 bg-red-950/40 hover:bg-red-900 border border-red-900 text-red-500 text-[8px] uppercase tracking-wider font-black rounded-xl transition-all"
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={handleSaveGroupCustomization}
                          disabled={isSavingGroup || !editingGroupName.trim()}
                          className="w-full py-2 bg-[#00FF00] disabled:bg-neutral-800 disabled:text-neutral-600 text-black rounded-xl font-black text-[9px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-md"
                        >
                          <Save size={12} /> {isSavingGroup ? 'Guardando...' : 'Guardar Datos'}
                        </button>
                      </div>
                    ) : (
                      <div>
                        <h4 className="font-black text-base uppercase text-white tracking-tight">{selectedGroup?.name}</h4>
                        <p className="text-[10px] text-neutral-500 font-mono mt-0.5">Creador: {friends.find(f => f.uid === selectedGroup?.createdBy)?.displayName || 'Tú'}</p>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Mejores Amigos Toggle (For direct chats only) */}
              {selectedFriend && (
                <div className="p-4 bg-neutral-950 border border-neutral-900 rounded-3xl space-y-3">
                  <div className="flex items-center gap-2.5">
                    <Star className={isBestFriend ? 'text-amber-400 fill-amber-400' : 'text-neutral-600'} size={18} />
                    <div className="text-left">
                      <h5 className="font-black text-[11px] text-white uppercase tracking-wider">Mejores Amigos</h5>
                      <p className="text-[9px] text-neutral-500 font-mono leading-tight">Acceso prioritario y contenido exclusivo</p>
                    </div>
                  </div>
                  
                  <button
                    onClick={handleToggleBestFriend}
                    className={`w-full py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider border flex items-center justify-center gap-1.5 transition-all ${
                      isBestFriend
                        ? 'bg-amber-400/10 border-amber-400/40 text-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.1)]'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {isBestFriend ? '⭐ Quitar de Mejores Amigos' : '➕ Añadir a Mejores Amigos'}
                  </button>
                </div>
              )}

              {/* Disappearing Messages Settings */}
              {(!selectedGroup || isCurrentUserAdmin) ? (
                <div className="p-4 bg-neutral-950 border border-neutral-900 rounded-3xl space-y-3 text-left">
                  <div className="flex items-center gap-2.5">
                    <Clock className="text-[#00FF00]" size={18} />
                    <div>
                      <h5 className="font-black text-[11px] text-white uppercase tracking-wider">Mensajes Temporales</h5>
                      <p className="text-[9px] text-neutral-500 font-mono leading-tight">Los mensajes se borrarán automáticamente</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1 p-1 bg-neutral-900 rounded-xl border border-neutral-850">
                    {[0, 7, 15, 30].map((days) => (
                      <button
                        key={days}
                        onClick={() => handleUpdateEphemeralDays(days)}
                        className={`py-2 rounded-lg text-[8px] font-mono font-black uppercase tracking-widest text-center transition-all ${
                          infoEphemeralDays === days
                            ? 'bg-[#00FF00] text-black font-extrabold'
                            : 'text-neutral-500 hover:text-white'
                        }`}
                      >
                        {days === 0 ? 'Off' : `${days}D`}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                // Non-admin view of ephemeral settings (just informational)
                <div className="p-4 bg-neutral-950 border border-neutral-900 rounded-3xl space-y-1 text-left">
                  <div className="flex items-center gap-2 text-neutral-400 font-mono text-[9px] uppercase tracking-wider">
                    <Clock size={12} className="text-amber-500" /> Mensajes Temporales:
                  </div>
                  <p className="text-[11px] font-extrabold text-white uppercase">
                    {selectedGroup.ephemeralDays && selectedGroup.ephemeralDays > 0 
                      ? `Activado (${selectedGroup.ephemeralDays} días)` 
                      : 'Desactivado'}
                  </p>
                  <p className="text-[8px] text-neutral-600 font-mono leading-tight">Solo un Administrador del grupo puede cambiar esta preferencia.</p>
                </div>
              )}

              {/* Group Users & Admin controls (For Group chats only) */}
              {selectedGroup && (
                <div className="p-4 bg-neutral-950 border border-neutral-900 rounded-3xl space-y-3 text-left">
                  <div className="flex items-center justify-between border-b border-neutral-900 pb-2">
                    <h5 className="font-black text-[11px] text-white uppercase tracking-wider flex items-center gap-1.5">
                      <Users size={14} className="text-[#00FF00]" /> Miembros ({selectedGroup.members.length})
                    </h5>
                    <span className="font-mono text-[8px] text-neutral-500 uppercase">Panel de control</span>
                  </div>

                  <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1">
                    {/* Render current user profile first */}
                    <div className="flex items-center justify-between p-2 bg-neutral-900/40 rounded-xl border border-neutral-900">
                      <div className="flex items-center gap-2 overflow-hidden flex-1">
                        <img
                          src={currentUser.photoUrl}
                          className="w-7 h-7 rounded-full object-cover"
                        />
                        <div className="text-left overflow-hidden flex-1">
                          <p className="font-bold text-[10px] text-white uppercase truncate">Tú ({currentUser.displayName})</p>
                          <p className="text-[8px] text-neutral-500 font-mono truncate">@{currentUser.username}</p>
                        </div>
                      </div>
                      <div className="flex gap-1">
                        {selectedGroup.createdBy === currentUser.uid && (
                          <span className="px-1.5 py-0.5 bg-amber-500/10 text-amber-500 border border-amber-500/30 font-mono text-[7px] uppercase rounded-md tracking-wider">Creador</span>
                        )}
                        {(selectedGroup.admins?.includes(currentUser.uid) || selectedGroup.createdBy === currentUser.uid) && (
                          <span className="px-1.5 py-0.5 bg-sky-500/10 text-sky-500 border border-sky-500/30 font-mono text-[7px] uppercase rounded-md tracking-wider">Admin</span>
                        )}
                      </div>
                    </div>

                    {/* Render other members */}
                    {groupMemberProfiles.filter(m => m.uid !== currentUser.uid).map((member) => {
                      const isMemberAdmin = selectedGroup.admins?.includes(member.uid) || selectedGroup.createdBy === member.uid;
                      const isCreator = selectedGroup.createdBy === member.uid;

                      return (
                        <div key={member.uid} className="flex items-center justify-between p-2 bg-neutral-900/10 hover:bg-neutral-900/30 border border-neutral-900 rounded-xl transition-colors">
                          <div className="flex items-center gap-2 overflow-hidden flex-1">
                            <img
                              src={member.photoUrl}
                              className="w-7 h-7 rounded-full object-cover border border-neutral-800"
                            />
                            <div className="text-left overflow-hidden flex-1">
                              <p className="font-bold text-[10px] text-white uppercase truncate">{member.displayName}</p>
                              <p className="text-[8px] text-neutral-500 font-mono truncate">@{member.username}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {/* Role tags */}
                            {isCreator && (
                              <span className="px-1.5 py-0.5 bg-amber-500/10 text-amber-500 border border-amber-500/30 font-mono text-[7px] uppercase rounded-md tracking-wider">Creador</span>
                            )}
                            {isMemberAdmin && !isCreator && (
                              <span className="px-1.5 py-0.5 bg-sky-500/10 text-sky-500 border border-sky-500/30 font-mono text-[7px] uppercase rounded-md tracking-wider">Admin</span>
                            )}

                            {/* Admin-only quick actions on other members */}
                            {isCurrentUserAdmin && !isCreator && (
                              <div className="flex gap-1 border-l border-neutral-800 pl-1.5">
                                {!isMemberAdmin && (
                                  <button
                                    onClick={() => handlePromoteToAdmin(member.uid)}
                                    className="p-1 hover:bg-neutral-800 text-sky-400 hover:text-white rounded transition-colors"
                                    title="Hacer Admin"
                                  >
                                    <Crown size={12} />
                                  </button>
                                )}
                                <button
                                  onClick={() => handleKickMember(member.uid)}
                                  className="p-1 hover:bg-neutral-800 text-red-500 hover:text-white rounded transition-colors"
                                  title="Expulsar"
                                >
                                  <Trash size={12} />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
