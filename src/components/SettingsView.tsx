import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  User, 
  Trash2, 
  LogOut, 
  Check, 
  AlertCircle, 
  Shield, 
  Clock, 
  Bell,
  Users,
  UserCheck,
  Plus,
  Loader2
} from 'lucide-react';
import { doc, setDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { UserProfile } from '../types';
import { 
  checkUsernameUnique, 
  updateUserProfile, 
  deleteUserAccount,
  createFriendGroup,
  updateFriendGroupFull,
  deleteFriendGroup,
  subscribeToFriendGroups,
  FriendGroup
} from '../lib/dbService';

interface SettingsViewProps {
  currentUser: UserProfile;
  friends: UserProfile[];
  onLogout: () => void;
  onProfileUpdate: (updated: UserProfile) => void;
  activeUidOverride?: string | null;
  onSwitchAccount?: (uid: string) => void;
  onAddGoogleAccount?: () => void;
}

export default function SettingsView({
  currentUser,
  friends,
  onLogout,
  onProfileUpdate,
  activeUidOverride = null,
  onSwitchAccount,
  onAddGoogleAccount
}: SettingsViewProps) {
  // Input states
  const [username, setUsername] = useState<string>(currentUser.username);
  const [displayName, setDisplayName] = useState<string>(currentUser.displayName);
  const [photoUrl, setPhotoUrl] = useState<string>(currentUser.photoUrl);
  const [expiresDuration, setExpiresDuration] = useState<number>(currentUser.settings?.expiresDuration || 12);
  const [maxViews, setMaxViews] = useState<number>(currentUser.settings?.maxViews || 1);
  const [pushPhotos, setPushPhotos] = useState<boolean>(currentUser.settings?.pushNotifications?.photos ?? true);
  const [pushMessages, setPushMessages] = useState<boolean>(currentUser.settings?.pushNotifications?.messages ?? true);
  const [pushRequests, setPushRequests] = useState<boolean>(currentUser.settings?.pushNotifications?.requests ?? true);
  const [privacyRequests, setPrivacyRequests] = useState<'anyone' | 'friends-of-friends'>(currentUser.settings?.privacyRequests || 'anyone');

  // Real-time username checking
  const [checkingUsername, setCheckingUsername] = useState<boolean>(false);
  const [isUsernameUnique, setIsUsernameUnique] = useState<boolean | null>(null);
  const [usernameError, setUsernameError] = useState<string>('');

  // Status flags
  const [saving, setSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState<boolean>(false);
  const [showLegalTerms, setShowLegalTerms] = useState<boolean>(false);

  // Friend Groups States
  const [groups, setGroups] = useState<FriendGroup[]>([]);
  const [showCreateGroup, setShowCreateGroup] = useState<boolean>(false);
  const [editingGroup, setEditingGroup] = useState<FriendGroup | null>(null);
  const [groupNameInput, setGroupNameInput] = useState<string>('');
  const [groupPhotoInput, setGroupPhotoInput] = useState<string>('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<string[]>([]);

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
      setGroupPhotoInput(base64);
    };
    reader.readAsDataURL(file);
  };

  // Subscribe to Friend Groups
  useEffect(() => {
    if (!currentUser) return;
    const unsub = subscribeToFriendGroups(currentUser.uid, (loadedGroups) => {
      setGroups(loadedGroups);
    });
    return () => unsub();
  }, [currentUser]);

  const handleSaveGroup = async () => {
    if (!groupNameInput.trim()) {
      alert('Por favor, ingresa un nombre para el grupo.');
      return;
    }
    
    try {
      setSaving(true);
      if (editingGroup) {
        // Creator is always a member, keep them
        const membersToSave = Array.from(new Set([currentUser.uid, ...selectedGroupMembers]));
        await updateFriendGroupFull(editingGroup.id, {
          name: groupNameInput.trim(),
          members: membersToSave,
          photoUrl: groupPhotoInput.trim()
        });
        alert('Grupo actualizado con éxito.');
      } else {
        await createFriendGroup(groupNameInput.trim(), selectedGroupMembers, currentUser.uid, groupPhotoInput.trim());
        alert('Grupo creado con éxito.');
      }
      
      // Reset state
      setGroupNameInput('');
      setGroupPhotoInput('');
      setSelectedGroupMembers([]);
      setShowCreateGroup(false);
      setEditingGroup(null);
    } catch (err) {
      console.error('Error saving group:', err);
      alert('Error al guardar el grupo.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGroupClick = async (groupId: string) => {
    if (confirm('¿Estás seguro de que quieres eliminar este grupo de amigos?')) {
      try {
        await deleteFriendGroup(groupId);
        setGroupNameInput('');
        setSelectedGroupMembers([]);
        setShowCreateGroup(false);
        setEditingGroup(null);
        alert('Grupo eliminado.');
      } catch (err) {
        console.error('Error deleting group:', err);
        alert('No se pudo eliminar el grupo.');
      }
    }
  };

  const handleToggleMember = (uid: string) => {
    setSelectedGroupMembers(prev => 
      prev.includes(uid) ? prev.filter(id => id !== uid) : [...prev, uid]
    );
  };

  // ----------------------------------------------------
  // MULTI-ACCOUNT STATES & HANDLERS
  // ----------------------------------------------------
  const [savedAccounts, setSavedAccounts] = useState<{ uid: string, displayName: string, username: string, photoUrl: string }[]>(() => {
    const savedStr = localStorage.getItem('zixi_saved_accounts');
    return savedStr ? JSON.parse(savedStr) : [];
  });

  const [showAddAccount, setShowAddAccount] = useState<boolean>(false);
  const [newAccName, setNewAccName] = useState<string>('');
  const [newAccUser, setNewAccUser] = useState<string>('');
  const [creatingAcc, setCreatingAcc] = useState<boolean>(false);

  const AVATARS = [
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80',
    'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=150&q=80',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=150&q=80',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80',
    'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=150&q=80',
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=150&q=80'
  ];

  // Sync profile edits with localized savedAccounts list dynamically
  useEffect(() => {
    if (currentUser) {
      const currentInSaved = savedAccounts.some(acc => acc.uid === currentUser.uid);
      if (!currentInSaved) {
        const updated = [...savedAccounts, {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          username: currentUser.username,
          photoUrl: currentUser.photoUrl
        }];
        localStorage.setItem('zixi_saved_accounts', JSON.stringify(updated));
        setSavedAccounts(updated);
      }
    }
  }, [currentUser]);

  const handleCreateAccount = async () => {
    const cleanUser = newAccUser.trim().toLowerCase().replace('@', '');
    const cleanName = newAccName.trim();
    if (!cleanUser || !cleanName) {
      alert('Por favor, ingresa un nombre y usuario válidos.');
      return;
    }

    try {
      setCreatingAcc(true);
      const unique = await checkUsernameUnique(cleanUser);
      if (!unique) {
        alert('Este nombre de usuario ya está en uso.');
        setCreatingAcc(false);
        return;
      }

      const newUid = `user_dev_${Date.now()}`;
      const randomAvatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];

      const newProfile: UserProfile = {
        uid: newUid,
        email: `${cleanUser}@zixivibe.app`,
        username: cleanUser,
        displayName: cleanName,
        photoUrl: randomAvatar,
        friends: [currentUser.uid], // Automatically mutually befriended
        bestFriends: [],
        streak: 3,
        createdAt: new Date().toISOString(),
        settings: {
          expiresDuration: 12,
          maxViews: 1,
          pushNotifications: { photos: true, messages: true, requests: true },
          privacyRequests: 'anyone'
        }
      };

      // 1. Create Firestore entry
      await setDoc(doc(db, 'users', newUid), newProfile);

      // 2. Mutual friendship union
      await updateDoc(doc(db, 'users', currentUser.uid), {
        friends: arrayUnion(newUid)
      });

      // 3. Add to saved accounts list
      let updatedSaved = [...savedAccounts];
      const isMeIn = updatedSaved.some(acc => acc.uid === currentUser.uid);
      if (!isMeIn) {
        updatedSaved.push({
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          username: currentUser.username,
          photoUrl: currentUser.photoUrl
        });
      }
      const newAccItem = {
        uid: newUid,
        displayName: cleanName,
        username: cleanUser,
        photoUrl: randomAvatar
      };
      updatedSaved.push(newAccItem);
      localStorage.setItem('zixi_saved_accounts', JSON.stringify(updatedSaved));
      setSavedAccounts(updatedSaved);

      // Clear input fields
      setNewAccName('');
      setNewAccUser('');
      setShowAddAccount(false);

      // Switch profile using App.tsx handler
      if (onSwitchAccount) {
        onSwitchAccount(newUid);
      }
    } catch (err) {
      console.error('Error creating secondary account:', err);
      alert('Ocurrió un error al crear la nueva cuenta.');
    } finally {
      setCreatingAcc(false);
    }
  };

  const handleRemoveSavedAccount = (uidToRemove: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (uidToRemove === currentUser.uid) {
      alert('No puedes eliminar la cuenta actualmente activa.');
      return;
    }
    if (confirm('¿Eliminar esta cuenta guardada de la lista de acceso rápido en este dispositivo?')) {
      const updated = savedAccounts.filter(acc => acc.uid !== uidToRemove);
      localStorage.setItem('zixi_saved_accounts', JSON.stringify(updated));
      setSavedAccounts(updated);
    }
  };

  // 1. Validate username changes in real-time
  useEffect(() => {
    const cleanUsername = username.trim().toLowerCase().replace('@', '');
    if (!cleanUsername) {
      setIsUsernameUnique(null);
      setUsernameError('');
      return;
    }

    if (cleanUsername === currentUser.username) {
      setIsUsernameUnique(true);
      setUsernameError('');
      return;
    }

    if (cleanUsername.length < 3) {
      setIsUsernameUnique(false);
      setUsernameError('Debe tener al menos 3 caracteres');
      return;
    }

    // Check if changed within 3 days
    if (currentUser.usernameLastChanged) {
      const lastChanged = new Date(currentUser.usernameLastChanged).getTime();
      const timeDiff = Date.now() - lastChanged;
      const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
      if (timeDiff < threeDaysMs) {
        const remainingMs = threeDaysMs - timeDiff;
        const remainingHours = Math.ceil(remainingMs / (1000 * 60 * 60));
        const remainingDays = Math.floor(remainingHours / 24);
        const hoursPart = remainingHours % 24;
        
        setIsUsernameUnique(false);
        if (remainingDays > 0) {
          setUsernameError(`Solo puedes cambiar tu usuario cada 3 días. Espera ${remainingDays}d y ${hoursPart}h.`);
        } else {
          setUsernameError(`Solo puedes cambiar tu usuario cada 3 días. Espera ${hoursPart}h.`);
        }
        return;
      }
    }

    const timer = setTimeout(async () => {
      setCheckingUsername(true);
      try {
        const unique = await checkUsernameUnique(cleanUsername, currentUser.uid);
        setIsUsernameUnique(unique);
        setUsernameError(unique ? '' : 'Usuario ya ocupado');
      } catch (err) {
        console.error(err);
      } finally {
        setCheckingUsername(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [username, currentUser.uid, currentUser.username, currentUser.usernameLastChanged]);

  // 2. Save Profile settings
  const handleSaveProfile = async () => {
    if (!displayName.trim() || isUsernameUnique === false) return;

    try {
      setSaving(true);
      const cleanNewUsername = username.trim().toLowerCase().replace('@', '');
      const hasUsernameChanged = cleanNewUsername !== currentUser.username;

      const updatedData: Partial<UserProfile> = {
        displayName: displayName.trim(),
        username: cleanNewUsername,
        photoUrl: photoUrl.trim(),
        settings: {
          expiresDuration,
          maxViews,
          pushNotifications: {
            photos: pushPhotos,
            messages: pushMessages,
            requests: pushRequests
          },
          privacyRequests
        }
      };

      if (hasUsernameChanged) {
        updatedData.usernameLastChanged = new Date().toISOString();
      }

      await updateUserProfile(currentUser.uid, updatedData);
      
      // Sync local context state
      onProfileUpdate({
        ...currentUser,
        ...updatedData
      } as UserProfile);

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      console.error('Failed to update profile settings:', err);
      alert('Error guardando los ajustes.');
    } finally {
      setSaving(false);
    }
  };

  // 8. Delete Account
  const handleDeleteAccount = async () => {
    try {
      await deleteUserAccount(currentUser.uid);
      onLogout();
    } catch (err) {
      console.error('Error deleting account:', err);
      alert('No se pudo borrar la cuenta.');
    }
  };

  // Handle local file change for profile photo editing
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  return (
    <div id="settings_view_container" className="flex-1 flex flex-col max-w-md mx-auto w-full px-4 overflow-y-auto pb-24 font-sans pt-4">
      <h2 className="font-mono text-[10px] text-neutral-500 uppercase tracking-widest mb-4">Ajustes de Perfil y Amigos</h2>

      {/* 1. EDIT PROFILE SECTION */}
      <div className="bg-neutral-950 rounded-[32px] border border-neutral-900 p-5 mb-6 text-left shadow-2xl">
        <h3 className="font-black text-xs text-neutral-400 uppercase tracking-wider mb-4 flex items-center gap-1.5">
          <User size={14} className="text-[#00FF00]" /> Cuenta e Identidad
        </h3>

        {/* Profile Pic Upload */}
        <div className="flex items-center gap-4 mb-4">
          <img src={photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'} className="w-16 h-16 rounded-full object-cover border-2 border-neutral-800" />
          <div>
            <label className="block text-[10px] font-black uppercase bg-neutral-900 hover:bg-[#00FF00] hover:text-black border border-neutral-800 px-3 py-1.5 rounded-xl cursor-pointer text-white text-center transition-all">
              Cambiar Foto
              <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
            </label>
          </div>
        </div>

        {/* Name inputs */}
        <div className="flex flex-col gap-3">
          <div>
            <label className="block text-[9px] font-mono text-neutral-500 uppercase tracking-wider mb-1">Nombre Visible</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-[#00FF00]"
            />
          </div>

          <div>
            <label className="block text-[9px] font-mono text-neutral-500 uppercase tracking-wider mb-1">@usuario único</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-600 font-bold text-sm">@</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full bg-neutral-900 border border-neutral-800 rounded-xl pl-7 pr-8 py-2.5 text-xs text-white uppercase font-black tracking-tight focus:outline-none focus:border-[#00FF00]"
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                {checkingUsername && <div className="w-4 h-4 border border-neutral-700 border-t-[#00FF00] rounded-full animate-spin" />}
                {!checkingUsername && isUsernameUnique === true && <Check size={14} className="text-[#00FF00]" />}
                {!checkingUsername && isUsernameUnique === false && <AlertCircle size={14} className="text-red-500" />}
              </div>
            </div>
            {usernameError && <p className="text-[10px] text-red-500 mt-1 uppercase font-mono">{usernameError}</p>}
          </div>
        </div>
      </div>

      {/* 5. APP CUSTOMIZATION / PRIVACY / EXPIRATION */}
      <div className="bg-neutral-950 rounded-[32px] border border-neutral-900 p-5 mb-6 text-left shadow-2xl">
        <h3 className="font-black text-xs text-neutral-400 uppercase tracking-wider mb-4 flex items-center gap-1.5">
          <Clock size={14} className="text-[#00FF00]" /> Personalización Efímera
        </h3>

        {/* Expiration Slider (12h to 24h) */}
        <div className="mb-4">
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">Duración de tus fotos</span>
            <span className="text-xs font-black text-[#00FF00]">{expiresDuration} Horas</span>
          </div>
          <input
            type="range"
            min={12}
            max={24}
            value={expiresDuration}
            onChange={(e) => setExpiresDuration(Number(e.target.value))}
            className="w-full accent-[#00FF00] h-1.5 bg-neutral-900 rounded-lg cursor-pointer"
          />
          <p className="text-[9px] text-neutral-600 font-mono uppercase mt-1">por defecto BeReal dura 12h, ajustable hasta 24h</p>
        </div>

        {/* Max Views Selector (1 to 5) */}
        <div className="mb-4">
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">Límite de vistas por foto</span>
            <span className="text-xs font-black text-[#00FF00]">{maxViews === 1 ? 'VISTA ÚNICA' : `${maxViews} Veces`}</span>
          </div>
          <input
            type="range"
            min={1}
            max={5}
            value={maxViews}
            onChange={(e) => setMaxViews(Number(e.target.value))}
            className="w-full accent-[#00FF00] h-1.5 bg-neutral-900 rounded-lg cursor-pointer"
            id="settings_max_views_slider"
          />
          <p className="text-[9px] text-neutral-600 font-mono uppercase mt-1">Cuántas veces pueden ver tus amigos cada una de tus fotos antes de que desaparezca (de 1 a 5 veces)</p>
        </div>

        {/* Privacy Selector */}
        <div className="mb-4">
          <label className="block text-[10px] font-mono text-neutral-400 uppercase tracking-wider mb-1.5">Quién puede enviarte solicitudes</label>
          <select
            value={privacyRequests}
            onChange={(e) => setPrivacyRequests(e.target.value as any)}
            className="w-full bg-neutral-900 border border-neutral-800 text-neutral-200 text-xs px-3 py-2 rounded-xl focus:outline-none"
          >
            <option value="anyone">CUALQUIERA</option>
            <option value="friends-of-friends">AMIGOS DE MIS AMIGOS</option>
          </select>
        </div>

        {/* Notification toggles */}
        <div>
          <span className="block text-[10px] font-mono text-neutral-400 uppercase tracking-wider mb-2 flex items-center gap-1">
            <Bell size={12} /> Preferencias de Avisos
          </span>
          <div className="flex flex-col gap-2 font-mono text-[10px]">
            <label className="flex items-center justify-between text-neutral-300">
              <span>Nuevas Fotos</span>
              <input
                type="checkbox"
                checked={pushPhotos}
                onChange={(e) => setPushPhotos(e.target.checked)}
                className="accent-[#00FF00]"
              />
            </label>
            <label className="flex items-center justify-between text-neutral-300">
              <span>Respuestas Privadas</span>
              <input
                type="checkbox"
                checked={pushMessages}
                onChange={(e) => setPushMessages(e.target.checked)}
                className="accent-[#00FF00]"
              />
            </label>
            <label className="flex items-center justify-between text-neutral-300">
              <span>Solicitudes de Amistad</span>
              <input
                type="checkbox"
                checked={pushRequests}
                onChange={(e) => setPushRequests(e.target.checked)}
                className="accent-[#00FF00]"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Expandable Legal & Terms Panel */}
      <div className="bg-neutral-950 rounded-[32px] border border-neutral-900 p-5 mb-6 text-left shadow-2xl">
        <button
          onClick={() => setShowLegalTerms(!showLegalTerms)}
          className="w-full flex items-center justify-between font-black text-xs text-neutral-400 uppercase tracking-wider focus:outline-none"
          type="button"
        >
          <span className="flex items-center gap-1.5">
            <Shield size={14} className="text-[#00FF00]" /> Condiciones y Privacidad
          </span>
          <span className="text-[#00FF00] font-mono text-[9px] uppercase tracking-wider">{showLegalTerms ? '▲ Ocultar' : '▼ Expandir'}</span>
        </button>

        <AnimatePresence>
          {showLegalTerms && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="border-t border-neutral-900 mt-4 pt-4 space-y-4 font-mono text-[10px] text-neutral-400 leading-relaxed">
                <div>
                  <h4 className="font-extrabold text-white uppercase tracking-wider mb-1">1. Condiciones de Uso</h4>
                  <p>
                    ZixiVibe es una red social efímera diseñada para fomentar interacciones reales sin filtros. Todo el contenido que publiques (imágenes o textos) desaparecerá tras un periodo estipulado de 12 horas o al alcanzar el límite de vistas configurado. No nos hacemos responsables del contenido subido por terceros. Queda estrictamente prohibido compartir material ofensivo, difamatorio o ilegal.
                  </p>
                </div>
                <div>
                  <h4 className="font-extrabold text-white uppercase tracking-wider mb-1">2. Política de Privacidad</h4>
                  <p>
                    Nos comprometemos con tu privacidad. Tus credenciales de inicio de sesión se utilizan de forma exclusiva para garantizar un acceso de sesión seguro mediante Firebase Authentication. Tu información no se venderá ni cederá a terceros con fines publicitarios o lucrativos. Puedes dar de baja tu perfil y borrar todo tu historial con un solo clic mediante el botón "Eliminar cuenta" en este panel.
                  </p>
                </div>
                <div className="bg-[#00FF00]/5 border border-[#00FF00]/10 p-3 rounded-xl text-neutral-300">
                  <p className="font-sans font-bold text-center">✓ Al usar esta aplicación, aceptas plenamente estos acuerdos.</p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Save Button */}
      <button
        onClick={handleSaveProfile}
        disabled={saving}
        className="w-full py-4 bg-[#00FF00] hover:bg-white text-black font-black uppercase tracking-widest text-sm rounded-2xl flex items-center justify-center gap-1.5 transition-colors duration-200 mb-6 shadow-lg shadow-[#00FF00]/5"
        id="save_settings_btn"
      >
        {saving ? 'Guardando...' : saveSuccess ? '✓ ¡Guardado con éxito!' : 'Guardar Ajustes'}
      </button>

      {/* SECCIÓN DE GRUPOS DE AMIGOS */}
      <div className="bg-neutral-950 rounded-[32px] border border-neutral-900 p-5 mb-6 text-left shadow-2xl">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-black text-xs text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
            <Users size={14} className="text-[#00FF00]" /> Grupos de Amigos ({groups.length})
          </h3>
          {!showCreateGroup && !editingGroup && (
            <button
              onClick={() => {
                setGroupNameInput('');
                setSelectedGroupMembers([]);
                setEditingGroup(null);
                setShowCreateGroup(true);
              }}
              className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-[#00FF00] hover:text-white border border-neutral-800 hover:border-neutral-700 rounded-xl text-[9px] font-mono uppercase tracking-wider transition-all flex items-center gap-1"
            >
              <Plus size={10} /> Nuevo Grupo
            </button>
          )}
        </div>

        {/* MODO CREAR O EDITAR GRUPO */}
        {(showCreateGroup || editingGroup) ? (
          <div className="bg-neutral-900/50 rounded-2xl border border-neutral-850 p-4 flex flex-col gap-3">
            <h4 className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest">
              {editingGroup ? 'Editar Grupo de Amigos' : 'Crear Nuevo Grupo de Amigos'}
            </h4>
            
            {/* Input Name */}
            <div>
              <label className="block text-[8px] font-mono text-neutral-500 uppercase tracking-wider mb-1">Nombre del Grupo</label>
              <input
                type="text"
                placeholder="Ej. Los Insanos, Besties, Coderos..."
                value={groupNameInput}
                onChange={(e) => setGroupNameInput(e.target.value)}
                className="w-full bg-black border border-neutral-800 text-xs text-neutral-200 px-3 py-2 rounded-xl focus:outline-none focus:border-[#00FF00]"
              />
            </div>

            {/* Input Photo */}
            <div>
              <label className="block text-[8px] font-mono text-neutral-500 uppercase tracking-wider mb-1">Foto del Grupo</label>
              <div className="flex items-center gap-3">
                {groupPhotoInput ? (
                  <img src={groupPhotoInput} className="w-10 h-10 rounded-xl object-cover border border-neutral-800" />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-black border border-neutral-800 flex items-center justify-center text-neutral-600">
                    <Users size={16} />
                  </div>
                )}
                <label className="flex-1 text-[9px] font-black uppercase bg-black hover:bg-[#00FF00] hover:text-black border border-neutral-800 px-3 py-2 rounded-xl cursor-pointer text-white text-center transition-all">
                  Subir Foto Real
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    onChange={handleGroupPhotoChange} 
                  />
                </label>
                {groupPhotoInput && (
                  <button
                    type="button"
                    onClick={() => setGroupPhotoInput('')}
                    className="px-2.5 py-2 bg-red-950/40 hover:bg-red-900 border border-red-900 text-red-500 text-[8px] uppercase tracking-wider font-black rounded-xl transition-all"
                  >
                    Quitar
                  </button>
                )}
              </div>
            </div>

            {/* Checkbox List of Friends */}
            <div>
              <label className="block text-[8px] font-mono text-neutral-500 uppercase tracking-wider mb-2">Selecciona Amigos ({selectedGroupMembers.length})</label>
              {friends.length === 0 ? (
                <p className="text-[10px] text-neutral-600 font-mono">No tienes amigos añadidos para meter en grupos aún.</p>
              ) : (
                <div className="max-h-40 overflow-y-auto flex flex-col gap-1.5 pr-1 scrollbar-thin">
                  {friends.map((friend) => {
                    const isSelected = selectedGroupMembers.includes(friend.uid);
                    return (
                      <div
                        key={friend.uid}
                        onClick={() => handleToggleMember(friend.uid)}
                        className={`flex items-center justify-between p-2 rounded-xl border cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-[#00FF00]/5 border-[#00FF00]/20'
                            : 'bg-black/40 border-neutral-900 hover:border-neutral-800'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <img src={friend.photoUrl} className="w-6 h-6 rounded-full object-cover" />
                          <span className="text-xs font-semibold text-neutral-200">{friend.displayName}</span>
                          <span className="text-[9px] font-mono text-neutral-500">@{friend.username}</span>
                        </div>
                        <div className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all ${
                          isSelected ? 'bg-[#00FF00] border-[#00FF00]' : 'border-neutral-700'
                        }`}>
                          {isSelected && <Check size={10} className="text-black stroke-[3px]" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Actions for Form */}
            <div className="flex gap-2 mt-2">
              <button
                onClick={handleSaveGroup}
                className="flex-1 py-2 bg-[#00FF00] hover:bg-white text-black font-black text-[10px] uppercase tracking-widest rounded-xl transition-all"
              >
                {editingGroup ? 'Guardar Cambios' : 'Crear Grupo'}
              </button>
              
              {editingGroup && (
                <button
                  onClick={() => handleDeleteGroupClick(editingGroup.id)}
                  className="px-3 bg-red-950/40 hover:bg-red-900 border border-red-900 text-red-400 rounded-xl transition-all flex items-center justify-center"
                  title="Eliminar Grupo"
                >
                  <Trash2 size={12} />
                </button>
              )}

              <button
                onClick={() => {
                  setShowCreateGroup(false);
                  setEditingGroup(null);
                  setGroupNameInput('');
                  setSelectedGroupMembers([]);
                }}
                className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-[10px] uppercase font-black tracking-widest transition-all"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          /* LIST OF FRIEND GROUPS */
          <div className="flex flex-col gap-2">
            {groups.length === 0 ? (
              <div className="py-4 text-center border border-dashed border-neutral-900 rounded-2xl">
                <p className="text-[10px] text-neutral-500 font-mono uppercase tracking-wider mb-0.5">Sin grupos de amigos</p>
                <p className="text-[9px] text-neutral-600 font-mono">Los grupos te permiten organizar a tus mejores amigos.</p>
              </div>
            ) : (
              groups.map((group) => {
                // Find member user profiles
                const groupFriendCount = group.members.filter(mUid => mUid !== currentUser.uid).length;
                
                return (
                  <div
                    key={group.id}
                    className="flex items-center justify-between p-3 rounded-2xl border border-neutral-900 bg-black/40 hover:border-neutral-800 transition-all group"
                  >
                    <div>
                      <h4 className="text-xs font-black text-white">{group.name}</h4>
                      <p className="text-[9px] font-mono text-neutral-500 uppercase tracking-wider mt-0.5">
                        {groupFriendCount} {groupFriendCount === 1 ? 'amigo' : 'amigos'} en el grupo
                      </p>
                    </div>
                    
                    <button
                      onClick={() => {
                        setEditingGroup(group);
                        setGroupNameInput(group.name);
                        setGroupPhotoInput(group.photoUrl || '');
                        // Exclude owner themselves from editing check list
                        setSelectedGroupMembers(group.members.filter(m => m !== currentUser.uid));
                        setShowCreateGroup(false);
                      }}
                      className="px-2.5 py-1 bg-neutral-900 hover:bg-[#00FF00] text-neutral-400 hover:text-black rounded-xl text-[9px] font-mono uppercase tracking-wider transition-all"
                    >
                      Editar
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* MULTI-ACCOUNT SWITCHER & MANAGER SECTION */}
      <div className="bg-neutral-950 rounded-[32px] border border-neutral-900 p-5 mb-6 text-left shadow-2xl">
        <h3 className="font-black text-xs text-neutral-400 uppercase tracking-wider mb-4 flex items-center gap-1.5">
          <Users size={14} className="text-[#00FF00]" /> Cuentas Guardadas ({savedAccounts.length})
        </h3>

        {/* Saved Accounts Grid */}
        <div className="flex flex-col gap-2.5 mb-4" id="saved_accounts_list">
          {savedAccounts.map((acc) => {
            const isActive = acc.uid === currentUser.uid;
            return (
              <div
                key={acc.uid}
                onClick={() => !isActive && onSwitchAccount && onSwitchAccount(acc.uid)}
                className={`flex items-center justify-between p-3 rounded-2xl border transition-all ${
                  isActive
                    ? 'bg-neutral-900/50 border-[#00FF00]/40 shadow-md shadow-[#00FF00]/5 cursor-default'
                    : 'bg-neutral-950 hover:bg-neutral-900/40 border-neutral-800/80 cursor-pointer hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center gap-3">
                  <img
                    src={acc.photoUrl}
                    alt={acc.displayName}
                    className="w-9 h-9 rounded-full object-cover border border-neutral-800"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <h4 className="text-xs font-bold text-white leading-tight">
                      {acc.displayName}
                    </h4>
                    <p className="text-[10px] font-mono text-neutral-400">
                      @{acc.username}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isActive ? (
                    <span className="font-mono text-[8px] bg-[#00FF00]/10 text-[#00FF00] px-2 py-1 rounded-full uppercase tracking-widest border border-[#00FF00]/30 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00FF00] animate-pulse" /> Activo
                    </span>
                  ) : (
                    <button
                      onClick={(e) => handleRemoveSavedAccount(acc.uid, e)}
                      className="p-1.5 text-neutral-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                      title="Quitar cuenta de la lista"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Create New Account Button / Form */}
        <button
          onClick={onAddGoogleAccount}
          className="w-full py-2.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
        >
          <Plus size={14} /> Añadir otra cuenta de Google
        </button>
      </div>

      {/* 6. SYSTEM UTILITIES AND DANGER ZONE */}
      <div className="bg-neutral-950 rounded-[32px] border border-neutral-900 p-5 mb-6 text-left shadow-2xl">
        <h3 className="font-black text-xs text-red-500 uppercase tracking-wider mb-4 flex items-center gap-1.5">
          Zona de peligro
        </h3>

        <div className="flex flex-col gap-3">
          <button
            onClick={onLogout}
            className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut size={14} /> Cerrar Sesión
          </button>

          {!showConfirmDelete ? (
            <button
              onClick={() => setShowConfirmDelete(true)}
              className="w-full py-3 bg-red-950/10 hover:bg-red-950/30 border border-red-950/20 text-red-400 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <Trash2 size={14} /> Eliminar Cuenta
            </button>
          ) : (
            <div className="bg-red-950/20 border border-red-500/30 p-3.5 rounded-xl text-center">
              <p className="text-[10px] font-mono uppercase text-red-400 mb-3 font-semibold leading-relaxed">
                ¡Atención! Esto eliminará de forma permanente tu perfil, racha, fotos y chats directos de Firestore. Esta acción es irreversible.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={handleDeleteAccount}
                  className="flex-1 py-2 bg-red-500 hover:bg-red-600 text-black font-black uppercase text-[10px] tracking-wider rounded-lg transition-colors"
                >
                  Confirmar Borrado
                </button>
                <button
                  onClick={() => setShowConfirmDelete(false)}
                  className="flex-1 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 font-bold uppercase text-[10px] tracking-wider rounded-lg transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
