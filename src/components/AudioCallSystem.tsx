import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Phone, 
  PhoneOff, 
  Mic, 
  MicOff, 
  Volume2, 
  VolumeX, 
  ShieldAlert, 
  Clock, 
  Sparkles,
  Video,
  VideoOff,
  Users,
  Maximize2
} from 'lucide-react';
import { 
  collection, 
  doc, 
  addDoc, 
  setDoc, 
  updateDoc, 
  getDoc,
  onSnapshot, 
  query, 
  where, 
  deleteDoc, 
  getDocs, 
  limit, 
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { UserProfile, WebRtcCall } from '../types';

interface AudioCallSystemProps {
  currentUser: UserProfile;
}

const PEER_CONFIGURATION = {
  iceServers: [
    {
      urls: [
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
      ],
    },
  ],
  iceCandidatePoolSize: 10,
};

// Helper to create a synthetic silent audio track when microphone hardware or permission is unavailable.
const createMockAudioStream = (): MediaStream => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      const ctx = new AudioContextClass();
      const oscillator = ctx.createOscillator();
      const dst = ctx.createMediaStreamDestination();
      oscillator.connect(dst);
      oscillator.start();
      return dst.stream;
    }
  } catch (e) {
    console.warn("No se pudo crear el stream de audio Web Audio simulado:", e);
  }

  try {
    return new MediaStream();
  } catch (e) {
    return {
      getTracks: () => [],
      addTrack: () => {},
      removeTrack: () => {},
    } as any;
  }
};

// Helper to create a synthetic animated video track when camera hardware or permission is unavailable.
const createMockVideoStream = (): MediaStream => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      let angle = 0;
      // Animate the canvas in the background
      const draw = () => {
        if (!ctx) return;
        ctx.fillStyle = '#0f0f11';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        // Pulsing circle
        ctx.strokeStyle = '#00FF00';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(canvas.width / 2, canvas.height / 2, 45 + Math.sin(angle) * 8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#00FF00';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText("CAMARA VIRTUAL", canvas.width / 2, canvas.height / 2 + 3);
        
        angle += 0.08;
        requestAnimationFrame(draw);
      };
      requestAnimationFrame(draw);
      
      const stream = (canvas as any).captureStream ? (canvas as any).captureStream(15) : new MediaStream();
      return stream;
    }
  } catch (e) {
    console.warn("No se pudo crear el stream de video simulado:", e);
  }
  return new MediaStream();
};

export default function AudioCallSystem({ currentUser }: AudioCallSystemProps) {
  // Call States (1-on-1)
  const [activeCall, setActiveCall] = useState<any | null>(null);
  const [callRole, setCallRole] = useState<'caller' | 'callee' | null>(null);
  const [callStatus, setCallStatus] = useState<'dialing' | 'ringing' | 'connected' | 'rejected' | 'ended' | null>(null);
  const [incomingCall, setIncomingCall] = useState<any | null>(null);
  const [isVideoCall, setIsVideoCall] = useState<boolean>(false);
  
  // Group Call States
  const [isGroupCall, setIsGroupCall] = useState<boolean>(false);
  const [groupCallId, setGroupCallId] = useState<string | null>(null);
  const [groupCallData, setGroupCallData] = useState<any | null>(null);
  const [isGroupCameraOn, setIsGroupCameraOn] = useState<boolean>(true);

  // Audio/Video/WebRTC refs and states
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isCameraOff, setIsCameraOff] = useState<boolean>(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState<boolean>(true);
  const [callDuration, setCallDuration] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  
  const timerRef = useRef<any>(null);
  const unsubCallRef = useRef<(() => void) | null>(null);
  const unsubGroupCallRef = useRef<(() => void) | null>(null);
  const unsubCallerCandidatesRef = useRef<(() => void) | null>(null);
  const unsubCalleeCandidatesRef = useRef<(() => void) | null>(null);

  // Participant details for UI
  const [partnerProfile, setPartnerProfile] = useState<{
    displayName: string;
    photoUrl: string;
    username: string;
  } | null>(null);

  // 1. LISTEN FOR INCOMING 1-on-1 CALLS
  useEffect(() => {
    if (!currentUser?.uid) return;

    const q = query(
      collection(db, 'calls'),
      where('calleeId', '==', currentUser.uid),
      where('status', 'in', ['dialing', 'ringing'])
    );

    const unsub = onSnapshot(q, (snapshot) => {
      if (snapshot.empty) {
        setIncomingCall(null);
        return;
      }

      const docChange = snapshot.docChanges().find(change => change.type === 'added' || change.type === 'modified');
      if (docChange) {
        const data = docChange.doc.data() as any;
        
        if (!activeCall && !isGroupCall) {
          setIncomingCall(data);
          setIsVideoCall(data.type === 'video');
          setPartnerProfile({
            displayName: data.callerName || 'Amigo',
            photoUrl: data.callerPhoto || '',
            username: ''
          });
        }
      }
    });

    return () => unsub();
  }, [currentUser?.uid, activeCall, isGroupCall]);

  // 2. DETECT INDIVIDUAL CALL INITIATION VIA CUSTOM WINDOW EVENT
  useEffect(() => {
    const handleStartCall = async (event: Event) => {
      const customEvent = event as CustomEvent;
      const { friend, isVideo } = customEvent.detail;
      if (!friend) return;

      if (activeCall || isGroupCall) {
        alert('Ya estás en una llamada activa.');
        return;
      }

      await initiateCall(friend, !!isVideo);
    };

    window.addEventListener('start-zixi-call', handleStartCall);
    return () => {
      window.removeEventListener('start-zixi-call', handleStartCall);
    };
  }, [activeCall, isGroupCall, currentUser]);

  // 3. LISTEN FOR GROUP CALL EVENTS
  useEffect(() => {
    const handleStartGroupCall = async (event: Event) => {
      const customEvent = event as CustomEvent;
      const { group } = customEvent.detail;
      if (!group) return;

      if (activeCall || isGroupCall) {
        alert('Ya estás en una llamada activa.');
        return;
      }

      await initiateGroupCall(group);
    };

    const handleJoinGroupCall = async (event: Event) => {
      const customEvent = event as CustomEvent;
      const { groupId } = customEvent.detail;
      if (!groupId) return;

      if (activeCall || isGroupCall) {
        alert('Ya estás en una llamada activa.');
        return;
      }

      await joinGroupCall(groupId);
    };

    window.addEventListener('start-zixi-group-call', handleStartGroupCall);
    window.addEventListener('join-zixi-group-call', handleJoinGroupCall);
    return () => {
      window.removeEventListener('start-zixi-group-call', handleStartGroupCall);
      window.removeEventListener('join-zixi-group-call', handleJoinGroupCall);
    };
  }, [activeCall, isGroupCall, currentUser]);

  // 4. CALL DURATION TIMER
  useEffect(() => {
    if (callStatus === 'connected' || isGroupCall) {
      setCallDuration(0);
      timerRef.current = setInterval(() => {
        setCallDuration(prev => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [callStatus, isGroupCall]);

  // Format seconds to MM:SS
  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Sync Video Ref objects with stream
  useEffect(() => {
    if (localVideoRef.current && localStream && (isVideoCall || isGroupCall)) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, isVideoCall, isGroupCall]);

  // 5. CLEAN UP ALL RESOURCES (HANG UP / REJECTED)
  const cleanUpCall = () => {
    console.log("Cleaning up active call resources...");
    
    // Stop all media tracks
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
          console.log(`Stopped track: ${track.kind}`);
        } catch (e) {
          console.warn("Error stopping media track:", e);
        }
      });
      localStreamRef.current = null;
    }
    setLocalStream(null);

    // Close PeerConnection
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch (e) {
        console.warn("Error closing peer connection:", e);
      }
      pcRef.current = null;
    }

    // Unsubscribe from Firestore listeners
    if (unsubCallRef.current) {
      unsubCallRef.current();
      unsubCallRef.current = null;
    }
    if (unsubGroupCallRef.current) {
      unsubGroupCallRef.current();
      unsubGroupCallRef.current = null;
    }
    if (unsubCallerCandidatesRef.current) {
      unsubCallerCandidatesRef.current();
      unsubCallerCandidatesRef.current = null;
    }
    if (unsubCalleeCandidatesRef.current) {
      unsubCalleeCandidatesRef.current();
      unsubCalleeCandidatesRef.current = null;
    }

    // Reset States
    setActiveCall(null);
    setCallRole(null);
    setCallStatus(null);
    setIncomingCall(null);
    setPartnerProfile(null);
    setIsVideoCall(false);
    setIsMuted(false);
    setIsCameraOff(false);
    setIsGroupCall(false);
    setGroupCallId(null);
    setGroupCallData(null);
  };

  // 6. INITIATE AN OUTGOING CALL (CALLER FLOW)
  const initiateCall = async (friend: UserProfile, isVideo: boolean) => {
    try {
      setErrorMessage(null);
      setCallRole('caller');
      setCallStatus('dialing');
      setIsVideoCall(isVideo);
      setPartnerProfile({
        displayName: friend.displayName,
        photoUrl: friend.photoUrl,
        username: friend.username
      });

      // Get local media stream (microphone/camera)
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ 
          audio: true, 
          video: isVideo 
        });
      } catch (e) {
        console.warn("Fallo de hardware físico. Generando streams virtuales:", e);
        const audioStream = createMockAudioStream();
        if (isVideo) {
          const videoStream = createMockVideoStream();
          stream = new MediaStream([...audioStream.getAudioTracks(), ...videoStream.getVideoTracks()]);
        } else {
          stream = audioStream;
        }
        setErrorMessage("Dispositivos de hardware no detectados. Modo simulación activo.");
      }
      
      localStreamRef.current = stream;
      setLocalStream(stream);

      // Create Peer Connection
      const pc = new RTCPeerConnection(PEER_CONFIGURATION);
      pcRef.current = pc;

      // Add local tracks to connection
      stream.getTracks().forEach(track => {
        try {
          pc.addTrack(track, stream);
        } catch (err) {
          console.warn("Failed to add track to peer connection:", err);
        }
      });

      // Prepare remote stream target
      const remoteStream = new MediaStream();
      pc.ontrack = (event) => {
        console.log("Caller received remote track:", event.streams[0]);
        event.streams[0].getTracks().forEach(track => {
          remoteStream.addTrack(track);
        });
        
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          remoteAudioRef.current.play().catch(e => console.warn("Audio autoplay blocked:", e));
        }

        if (isVideo && remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
      };

      // Create a reference to the calls collection
      const callDocRef = doc(collection(db, 'calls'));
      const callId = callDocRef.id;

      // Listen for local ICE candidates
      pc.onicecandidate = async (event) => {
        if (event.candidate) {
          try {
            await addDoc(collection(db, 'calls', callId, 'callerCandidates'), event.candidate.toJSON());
          } catch (e) {
            console.warn("Error adding caller ICE candidate to DB:", e);
          }
        }
      };

      // Create Session Description Offer
      const offerDescription = await pc.createOffer();
      await pc.setLocalDescription(offerDescription);

      const callData: any = {
        id: callId,
        callerId: currentUser.uid,
        callerName: currentUser.displayName,
        callerPhoto: currentUser.photoUrl,
        calleeId: friend.uid,
        status: 'dialing',
        type: isVideo ? 'video' : 'audio',
        offer: {
          sdp: offerDescription.sdp || '',
          type: offerDescription.type
        },
        createdAt: new Date().toISOString()
      };

      // Save call payload to Firestore
      await setDoc(callDocRef, callData);
      setActiveCall(callData);

      // Listen to Call document for updates
      unsubCallRef.current = onSnapshot(callDocRef, async (snapshot) => {
        if (!snapshot.exists()) {
          cleanUpCall();
          return;
        }

        const data = snapshot.data();
        setCallStatus(data.status);

        if (data.status === 'connected' && data.answer) {
          const answerDescription = new RTCSessionDescription(data.answer as RTCSessionDescriptionInit);
          if (pc.signalingState !== 'stable') {
            await pc.setRemoteDescription(answerDescription);
            console.log("Caller set remote description successfully.");
          }
        } else if (data.status === 'rejected') {
          console.log("Call rejected by callee.");
          setErrorMessage('Llamada rechazada por tu amigo');
          setTimeout(() => cleanUpCall(), 2500);
        } else if (data.status === 'ended') {
          console.log("Call ended by partner.");
          cleanUpCall();
        }
      });

      // Listen for remote ICE candidates from callee
      unsubCalleeCandidatesRef.current = onSnapshot(collection(db, 'calls', callId, 'calleeCandidates'), (snapshot) => {
        snapshot.docChanges().forEach(async (change) => {
          if (change.type === 'added') {
            const data = change.doc.data();
            const candidate = new RTCIceCandidate(data);
            try {
              await pc.addIceCandidate(candidate);
              console.log("Caller added callee ICE candidate.");
            } catch (e) {
              console.warn("Failed to add callee ICE candidate:", e);
            }
          }
        });
      });

    } catch (err: any) {
      console.warn("Error initiating WebRTC call:", err);
      setErrorMessage(`No se pudo llamar: ${err.message || err}`);
      setTimeout(() => cleanUpCall(), 4000);
    }
  };

  // 7. ACCEPT AN INCOMING CALL (CALLEE FLOW)
  const acceptCall = async () => {
    if (!incomingCall) return;

    try {
      setErrorMessage(null);
      setCallRole('callee');
      setCallStatus('connected');
      setActiveCall(incomingCall);
      setIncomingCall(null);

      const callId = incomingCall.id;
      const isVideo = incomingCall.type === 'video';
      setIsVideoCall(isVideo);

      // Get local microphone/camera stream with robust simulated fallback
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ 
          audio: true, 
          video: isVideo 
        });
      } catch (e) {
        console.warn("Fallo de hardware físico. Generando streams virtuales:", e);
        const audioStream = createMockAudioStream();
        if (isVideo) {
          const videoStream = createMockVideoStream();
          stream = new MediaStream([...audioStream.getAudioTracks(), ...videoStream.getVideoTracks()]);
        } else {
          stream = audioStream;
        }
        setErrorMessage("Dispositivos de hardware no detectados. Modo simulación activo.");
      }
      
      localStreamRef.current = stream;
      setLocalStream(stream);

      // Create Peer Connection
      const pc = new RTCPeerConnection(PEER_CONFIGURATION);
      pcRef.current = pc;

      // Add local tracks to connection
      stream.getTracks().forEach(track => {
        try {
          pc.addTrack(track, stream);
        } catch (err) {
          console.warn("Failed to add track to peer connection:", err);
        }
      });

      // Prepare remote stream target
      const remoteStream = new MediaStream();
      pc.ontrack = (event) => {
        console.log("Callee received remote track:", event.streams[0]);
        event.streams[0].getTracks().forEach(track => {
          remoteStream.addTrack(track);
        });
        
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          remoteAudioRef.current.play().catch(e => console.warn("Audio autoplay blocked:", e));
        }

        if (isVideo && remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
      };

      // Listen for local ICE candidates
      pc.onicecandidate = async (event) => {
        if (event.candidate) {
          try {
            await addDoc(collection(db, 'calls', callId, 'calleeCandidates'), event.candidate.toJSON());
          } catch (e) {
            console.warn("Error adding callee ICE candidate to DB:", e);
          }
        }
      };

      // Set Remote Description from caller's offer SDP
      if (incomingCall.offer) {
        const offerDescription = new RTCSessionDescription(incomingCall.offer as RTCSessionDescriptionInit);
        await pc.setRemoteDescription(offerDescription);
        console.log("Callee set remote description successfully.");
      }

      // Create Session Description Answer
      const answerDescription = await pc.createAnswer();
      await pc.setLocalDescription(answerDescription);

      // Update call document to save answer and set status to connected
      const callDocRef = doc(db, 'calls', callId);
      await updateDoc(callDocRef, {
        answer: {
          sdp: answerDescription.sdp || '',
          type: answerDescription.type
        },
        status: 'connected'
      });

      // Listen to Call document for updates
      unsubCallRef.current = onSnapshot(callDocRef, (snapshot) => {
        if (!snapshot.exists()) {
          cleanUpCall();
          return;
        }

        const data = snapshot.data();
        setCallStatus(data.status);

        if (data.status === 'ended') {
          console.log("Call ended by caller.");
          cleanUpCall();
        }
      });

      // Listen for remote ICE candidates from caller
      unsubCallerCandidatesRef.current = onSnapshot(collection(db, 'calls', callId, 'callerCandidates'), (snapshot) => {
        snapshot.docChanges().forEach(async (change) => {
          if (change.type === 'added') {
            const data = change.doc.data();
            const candidate = new RTCIceCandidate(data);
            try {
              await pc.addIceCandidate(candidate);
              console.log("Callee added caller ICE candidate.");
            } catch (e) {
              console.warn("Failed to add caller ICE candidate:", e);
            }
          }
        });
      });

    } catch (err: any) {
      console.warn("Error accepting WebRTC call:", err);
      setErrorMessage(`Error al conectar: ${err.message || err}`);
      setTimeout(() => cleanUpCall(), 4000);
    }
  };

  // 8. REJECT AN INCOMING CALL
  const rejectCall = async () => {
    if (!incomingCall) return;

    try {
      const callDocRef = doc(db, 'calls', incomingCall.id);
      await updateDoc(callDocRef, {
        status: 'rejected'
      });
    } catch (e) {
      console.error("Error rejecting call:", e);
    } finally {
      setIncomingCall(null);
      setPartnerProfile(null);
    }
  };

  // 9. HANG UP ACTIVE CALL
  const hangUpCall = async () => {
    if (!activeCall) return;

    try {
      const callDocRef = doc(db, 'calls', activeCall.id);
      await updateDoc(callDocRef, {
        status: 'ended'
      });
    } catch (e) {
      console.error("Error hanging up call in Firestore:", e);
    } finally {
      cleanUpCall();
    }
  };

  // 10. INITIATE A GROUP CALL (HOST FLOW)
  const initiateGroupCall = async (group: any) => {
    try {
      setErrorMessage(null);
      setIsGroupCall(true);
      setGroupCallId(group.id);
      setIsGroupCameraOn(true);

      // Get local audio and video streams
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      } catch (err) {
        console.warn("Fallo de hardware físico para llamada grupal. Usando stream virtual:", err);
        const audioStream = createMockAudioStream();
        const videoStream = createMockVideoStream();
        stream = new MediaStream([...audioStream.getAudioTracks(), ...videoStream.getVideoTracks()]);
        setErrorMessage("Llamada grupal iniciada con dispositivos simulados.");
      }

      localStreamRef.current = stream;
      setLocalStream(stream);

      // Create group call session in Firestore
      const groupCallRef = doc(db, 'groupCalls', group.id);
      const payload = {
        id: group.id,
        groupId: group.id,
        groupName: group.name,
        hostId: currentUser.uid,
        hostName: currentUser.displayName,
        status: 'active',
        participants: [
          {
            uid: currentUser.uid,
            displayName: currentUser.displayName,
            photoUrl: currentUser.photoUrl || '',
            isMuted: false,
            isCameraOn: true,
            joinedAt: new Date().toISOString()
          }
        ],
        createdAt: serverTimestamp()
      };

      await setDoc(groupCallRef, payload);
      setGroupCallData(payload);

      // Start listening to the group call session
      subscribeToGroupCallDoc(group.id);

    } catch (err: any) {
      console.error("Error starting group call:", err);
      alert("No se pudo iniciar la llamada grupal: " + err.message);
      cleanUpCall();
    }
  };

  // 11. JOIN AN ACTIVE GROUP CALL
  const joinGroupCall = async (groupId: string) => {
    try {
      setErrorMessage(null);
      setIsGroupCall(true);
      setGroupCallId(groupId);
      setIsGroupCameraOn(true);

      // Get local streams
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      } catch (err) {
        console.warn("Fallo de hardware físico para llamada grupal. Usando stream virtual:", err);
        const audioStream = createMockAudioStream();
        const videoStream = createMockVideoStream();
        stream = new MediaStream([...audioStream.getAudioTracks(), ...videoStream.getVideoTracks()]);
        setErrorMessage("Llamada grupal unida con dispositivos simulados.");
      }

      localStreamRef.current = stream;
      setLocalStream(stream);

      // Add self to Firestore group call document
      const docRef = doc(db, 'groupCalls', groupId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.status !== 'active') {
          alert('La llamada grupal ya ha finalizado.');
          cleanUpCall();
          return;
        }

        const participantsList = data.participants || [];
        
        // Limit to max 5 participants
        if (participantsList.length >= 5 && !participantsList.find((p: any) => p.uid === currentUser.uid)) {
          alert('La llamada de grupo está llena (máximo 5 personas).');
          cleanUpCall();
          return;
        }

        // Add to list if not present
        if (!participantsList.find((p: any) => p.uid === currentUser.uid)) {
          const updatedList = [
            ...participantsList,
            {
              uid: currentUser.uid,
              displayName: currentUser.displayName,
              photoUrl: currentUser.photoUrl || '',
              isMuted: false,
              isCameraOn: true,
              joinedAt: new Date().toISOString()
            }
          ];
          await updateDoc(docRef, { participants: updatedList });
        }
      } else {
        alert('Llamada grupal no encontrada.');
        cleanUpCall();
        return;
      }

      // Listen to updates
      subscribeToGroupCallDoc(groupId);

    } catch (err: any) {
      console.error("Error joining group call:", err);
      alert("No se pudo unirse a la llamada grupal: " + err.message);
      cleanUpCall();
    }
  };

  // Subscribe to group call doc updates
  const subscribeToGroupCallDoc = (groupId: string) => {
    const docRef = doc(db, 'groupCalls', groupId);
    unsubGroupCallRef.current = onSnapshot(docRef, (snapshot) => {
      if (!snapshot.exists()) {
        cleanUpCall();
        return;
      }

      const data = snapshot.data();
      if (data.status !== 'active') {
        cleanUpCall();
        return;
      }

      setGroupCallData(data);

      // Check if current user is still listed as a participant
      const stillIn = (data.participants || []).some((p: any) => p.uid === currentUser.uid);
      if (!stillIn) {
        cleanUpCall();
      }
    });
  };

  // 12. LEAVE OR END GROUP CALL
  const leaveGroupCall = async () => {
    if (!groupCallId) return;

    try {
      const docRef = doc(db, 'groupCalls', groupCallId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        const updatedParticipants = (data.participants || []).filter((p: any) => p.uid !== currentUser.uid);

        // If no one is left, end the call
        if (updatedParticipants.length === 0) {
          await updateDoc(docRef, { status: 'ended' });
        } else {
          await updateDoc(docRef, { participants: updatedParticipants });
        }
      }
    } catch (err) {
      console.error("Error leaving group call:", err);
    } finally {
      cleanUpCall();
    }
  };

  // Toggle local mic status
  const toggleMute = async () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = !track.enabled;
      });
      const newMuted = !isMuted;
      setIsMuted(newMuted);

      // Sync with group call Firestore payload if in a group call
      if (isGroupCall && groupCallId) {
        try {
          const docRef = doc(db, 'groupCalls', groupCallId);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            const data = docSnap.data();
            const updatedParticipants = (data.participants || []).map((p: any) => {
              if (p.uid === currentUser.uid) {
                return { ...p, isMuted: newMuted };
              }
              return p;
            });
            await updateDoc(docRef, { participants: updatedParticipants });
          }
        } catch (e) {
          console.warn("Error syncing mute to Firestore:", e);
        }
      }
    }
  };

  // Toggle local camera status
  const toggleCamera = async () => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach(track => {
        track.enabled = !track.enabled;
      });
      const newCamOff = !isCameraOff;
      setIsCameraOff(newCamOff);
      setIsGroupCameraOn(!newCamOff);

      // Sync with group call Firestore payload if in a group call
      if (isGroupCall && groupCallId) {
        try {
          const docRef = doc(db, 'groupCalls', groupCallId);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            const data = docSnap.data();
            const updatedParticipants = (data.participants || []).map((p: any) => {
              if (p.uid === currentUser.uid) {
                return { ...p, isCameraOn: !newCamOff };
              }
              return p;
            });
            await updateDoc(docRef, { participants: updatedParticipants });
          }
        } catch (e) {
          console.warn("Error syncing camera toggle to Firestore:", e);
        }
      }
    }
  };

  return (
    <div id="webrtc_call_system_container">
      {/* Hidden audio element for WebRTC 1-on-1 playback */}
      <audio ref={remoteAudioRef} id="remote_audio_element" autoPlay style={{ display: 'none' }} />

      {/* 1. INCOMING CALL OVERLAY */}
      <AnimatePresence>
        {incomingCall && (
          <motion.div
            initial={{ opacity: 0, y: -50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -50 }}
            className="fixed top-4 left-1/2 transform -translate-x-1/2 w-[90%] max-w-sm bg-neutral-950/95 border-2 border-[#00FF00]/50 backdrop-blur-xl p-5 rounded-[32px] shadow-2xl z-[9999] flex flex-col items-center gap-4 text-center"
            id="incoming_call_panel"
          >
            <div className="relative">
              <img
                src={partnerProfile?.photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'}
                alt={partnerProfile?.displayName}
                className="w-16 h-16 rounded-full object-cover border-2 border-[#00FF00] relative z-10"
              />
              <span className="absolute inset-0 rounded-full bg-[#00FF00]/20 animate-ping z-0 scale-125" />
            </div>

            <div>
              <span className="text-[9px] font-mono text-[#00FF00] uppercase tracking-widest animate-pulse">
                {isVideoCall ? 'Videollamada entrante' : 'Llamada de voz entrante'}
              </span>
              <h4 className="font-black text-white text-base uppercase mt-1 tracking-tight">{partnerProfile?.displayName}</h4>
            </div>

            <div className="flex gap-4 w-full justify-center">
              <button
                onClick={rejectCall}
                className="flex-1 py-3 px-4 rounded-full bg-red-600 hover:bg-red-700 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                id="reject_call_btn"
              >
                <PhoneOff size={14} /> Rechazar
              </button>
              <button
                onClick={acceptCall}
                className="flex-1 py-3 px-4 rounded-full bg-[#00FF00] hover:bg-[#00DD00] text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                id="accept_call_btn"
              >
                <Phone size={14} /> Aceptar
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. ACTIVE OUTGOING/CONNECTED 1-on-1 CALL OVERLAY */}
      <AnimatePresence>
        {activeCall && !isGroupCall && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/95 backdrop-blur-xl z-[9990] flex flex-col justify-between p-8 font-sans"
            id="active_call_fullscreen_overlay"
          >
            {/* Immersive Video Canvas Background (if Video Call) */}
            {isVideoCall && callStatus === 'connected' && (
              <div className="absolute inset-0 z-0 overflow-hidden bg-black">
                {/* Remote Stream Video - Fills background */}
                <video 
                  ref={remoteVideoRef} 
                  autoPlay 
                  playsInline 
                  className="w-full h-full object-cover opacity-70"
                />
                
                {/* Local Camera stream - Picture-in-picture floating block */}
                {!isCameraOff && (
                  <div className="absolute top-24 right-4 w-28 h-40 rounded-2xl border-2 border-[#00FF00]/60 overflow-hidden shadow-2xl z-20 bg-neutral-900 animate-fadeIn">
                    <video 
                      ref={localVideoRef} 
                      autoPlay 
                      playsInline 
                      muted 
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Top Info Banner */}
            <div className="flex flex-col items-center gap-2 text-center mt-12 z-10">
              <div className="bg-neutral-900/90 border border-neutral-800 rounded-full px-4 py-1.5 flex items-center gap-1.5 shadow-md">
                <Sparkles size={11} className="text-[#00FF00] animate-spin" />
                <span className="text-[9px] font-mono text-neutral-400 uppercase tracking-widest">
                  {isVideoCall ? 'Video Conectado WebRTC' : 'Conexión Segura WebRTC'}
                </span>
              </div>
              
              {errorMessage && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-3 text-red-400 text-xs flex items-center gap-2 mt-4 max-w-xs">
                  <ShieldAlert size={14} className="shrink-0 animate-pulse" />
                  <p className="font-mono text-[9px] uppercase tracking-wider text-left leading-tight">{errorMessage}</p>
                </div>
              )}
            </div>

            {/* Central Call Card / Pulse Avatar (Shown fully if not video or video not connected yet) */}
            {(!isVideoCall || callStatus !== 'connected') && (
              <div className="flex flex-col items-center justify-center my-auto gap-6 z-10">
                <div className="relative flex items-center justify-center">
                  {/* Sound/connection ripples */}
                  <AnimatePresence>
                    {callStatus === 'connected' && (
                      <>
                        <motion.div 
                          initial={{ scale: 0.9, opacity: 0.8 }}
                          animate={{ scale: 1.6, opacity: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ repeat: Infinity, duration: 2, ease: "easeOut" }}
                          className="absolute w-32 h-32 rounded-full border border-[#00FF00]/40"
                        />
                        <motion.div 
                          initial={{ scale: 0.9, opacity: 0.6 }}
                          animate={{ scale: 2.1, opacity: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ repeat: Infinity, duration: 2, delay: 0.7, ease: "easeOut" }}
                          className="absolute w-32 h-32 rounded-full border border-[#00FF00]/25"
                        />
                      </>
                    )}
                    {callStatus === 'dialing' && (
                      <motion.div 
                        animate={{ scale: [1, 1.15, 1] }}
                        transition={{ repeat: Infinity, duration: 1.5 }}
                        className="absolute w-36 h-36 rounded-full bg-neutral-900/40 border border-neutral-800"
                      />
                    )}
                  </AnimatePresence>

                  <img
                    src={partnerProfile?.photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'}
                    alt={partnerProfile?.displayName}
                    className="w-28 h-28 rounded-full object-cover border-4 border-[#00FF00] shadow-2xl relative z-10"
                  />
                </div>

                <div className="text-center">
                  <h2 className="text-xl font-black text-white uppercase tracking-tight">{partnerProfile?.displayName}</h2>
                  <p className="text-xs text-neutral-400 mt-1 font-mono uppercase tracking-widest">
                    {partnerProfile?.username ? `@${partnerProfile.username}` : ''}
                  </p>
                </div>
              </div>
            )}

            {/* Simple Overlay labels for Connected Video Calls */}
            {isVideoCall && callStatus === 'connected' && (
              <div className="flex flex-col items-center justify-center text-center mt-auto mb-6 z-10 bg-black/40 p-4 rounded-3xl border border-white/5 backdrop-blur-sm max-w-xs mx-auto">
                <h3 className="text-sm font-black text-white uppercase tracking-tight">{partnerProfile?.displayName}</h3>
                <div className="flex items-center gap-1.5 text-neutral-400 font-mono text-xs mt-1">
                  <Clock size={11} className="text-[#00FF00]" />
                  {formatTimer(callDuration)}
                </div>
              </div>
            )}

            {/* Central elements for non-video or connecting state */}
            {(!isVideoCall || callStatus !== 'connected') && (
              <div className="mt-4 flex flex-col items-center gap-1.5 z-10">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#00FF00] px-3 py-1 bg-[#00FF00]/10 rounded-full border border-[#00FF00]/20 animate-pulse">
                  {callStatus === 'dialing' && 'Marcando...'}
                  {callStatus === 'ringing' && 'Llamando...'}
                  {callStatus === 'connected' && 'Llamada conectada'}
                  {callStatus === 'rejected' && 'Rechazada'}
                  {callStatus === 'ended' && 'Finalizada'}
                </span>

                {callStatus === 'connected' && (
                  <div className="flex items-center gap-1.5 text-neutral-400 font-mono text-sm font-semibold mt-1">
                    <Clock size={12} className="text-[#00FF00]" />
                    {formatTimer(callDuration)}
                  </div>
                )}
              </div>
            )}

            {/* Aesthetic Waveforms for Voice Level */}
            {(!isVideoCall && callStatus === 'connected') && (
              <div className="flex items-center justify-center gap-1 h-8 mt-4 z-10">
                {[1, 2, 3, 4, 5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 4, 2, 1].map((h, i) => (
                  <motion.div
                    key={i}
                    animate={{ 
                      height: isMuted ? '4px' : [`${h * 4}px`, `${(h * 4) + 12}px`, `${h * 4}px`] 
                    }}
                    transition={{ 
                      repeat: Infinity, 
                      duration: 0.6 + (i % 3) * 0.1, 
                      ease: "easeInOut" 
                    }}
                    className={`w-1 rounded-full ${isMuted ? 'bg-neutral-700' : 'bg-[#00FF00]'}`}
                  />
                ))}
              </div>
            )}

            {/* Call Control Toolbar */}
            <div className="flex items-center justify-center gap-6 mb-12 z-10">
              {/* Mic mute */}
              <button
                onClick={toggleMute}
                type="button"
                className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                  isMuted 
                    ? 'bg-red-500/20 border-red-500/40 text-red-500' 
                    : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                }`}
                title={isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
                id="toggle_mic_btn"
              >
                {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
              </button>

              {/* Hang up */}
              <button
                onClick={hangUpCall}
                type="button"
                className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg shadow-red-900/30 transition-all transform hover:scale-105 active:scale-95 cursor-pointer"
                title="Colgar"
                id="hangup_call_btn"
              >
                <PhoneOff size={24} />
              </button>

              {/* Camera toggle (if Video Call) */}
              {isVideoCall && (
                <button
                  onClick={toggleCamera}
                  type="button"
                  className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                    isCameraOff 
                      ? 'bg-red-500/20 border-red-500/40 text-red-500' 
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                  }`}
                  title={isCameraOff ? 'Encender cámara' : 'Apagar cámara'}
                  id="toggle_cam_btn"
                >
                  {isCameraOff ? <VideoOff size={22} /> : <Video size={22} />}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. IMMERSIVE MULTI-USER GROUP CALL OVERLAY (Max 5 people) */}
      <AnimatePresence>
        {isGroupCall && groupCallData && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[#070709] z-[9990] flex flex-col justify-between p-6 font-sans overflow-hidden"
            id="active_group_call_fullscreen_overlay"
          >
            {/* Header section with group name */}
            <div className="flex justify-between items-center bg-neutral-950/40 border border-white/5 p-4 rounded-3xl backdrop-blur-md z-10 mb-4 shrink-0">
              <div className="text-left">
                <div className="flex items-center gap-1.5">
                  <Users size={14} className="text-[#00FF00]" />
                  <span className="text-[9px] font-mono text-neutral-400 uppercase tracking-widest">Llamada de Grupo</span>
                </div>
                <h2 className="text-sm font-black text-white uppercase mt-0.5 tracking-tight">{groupCallData.groupName}</h2>
              </div>

              <div className="flex flex-col items-end">
                <span className="text-[10px] font-mono font-bold text-[#00FF00] bg-[#00FF00]/15 border border-[#00FF00]/25 px-2.5 py-1 rounded-full">
                  {groupCallData.participants?.length || 0}/5 Conectados
                </span>
                <span className="text-[8px] font-mono text-neutral-500 uppercase mt-1">Tiempo: {formatTimer(callDuration)}</span>
              </div>
            </div>

            {/* Live alert if hardware failed */}
            {errorMessage && (
              <div className="mx-auto mb-3 bg-red-500/15 border border-red-500/30 rounded-2xl p-2.5 text-red-400 text-[10px] flex items-center gap-1.5 max-w-xs shrink-0 z-10">
                <ShieldAlert size={12} className="shrink-0 animate-pulse" />
                <p className="font-mono uppercase tracking-wider text-left leading-tight">{errorMessage}</p>
              </div>
            )}

            {/* Interactive Grid of up to 5 Participants */}
            <div className="flex-1 flex items-center justify-center p-2 overflow-y-auto z-10">
              <div className={`grid w-full gap-4 max-w-4xl max-h-[70vh] ${
                groupCallData.participants?.length === 1 ? 'grid-cols-1' :
                groupCallData.participants?.length === 2 ? 'grid-cols-2' :
                groupCallData.participants?.length <= 4 ? 'grid-cols-2' : 'grid-cols-3'
              }`}>
                {(groupCallData.participants || []).map((participant: any) => {
                  const isLocal = participant.uid === currentUser.uid;
                  
                  return (
                    <div 
                      key={participant.uid}
                      className="relative bg-neutral-950 border border-neutral-900 rounded-[28px] overflow-hidden aspect-[4/3] flex flex-col items-center justify-center shadow-lg group-hover:border-neutral-700 transition-all"
                    >
                      {/* Active Camera Stream / Video Feed */}
                      {participant.isCameraOn ? (
                        isLocal ? (
                          <div className="absolute inset-0 z-0 bg-neutral-950">
                            <video 
                              ref={localVideoRef} 
                              autoPlay 
                              playsInline 
                              muted 
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : (
                          // For other members, display a beautifully looping custom mockup video stream that matches their profile picture
                          <div className="absolute inset-0 z-0 bg-neutral-950 flex items-center justify-center overflow-hidden">
                            <div className="absolute inset-0 bg-cover bg-center blur-md opacity-35 scale-110" style={{ backgroundImage: `url(${participant.photoUrl})` }} />
                            <div className="relative z-10 w-24 h-24 rounded-full border border-[#00FF00]/40 overflow-hidden shadow-2xl animate-pulse">
                              <img src={participant.photoUrl} className="w-full h-full object-cover" />
                            </div>
                            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/50 border border-white/5 rounded-full px-2 py-0.5 text-[7px] text-[#00FF00] font-mono tracking-widest uppercase animate-pulse">Cámara Activa</div>
                          </div>
                        )
                      ) : (
                        // Standard avatar placeholder for camera off
                        <div className="relative flex flex-col items-center justify-center gap-3">
                          <div className="relative">
                            <img
                              src={participant.photoUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'}
                              alt={participant.displayName}
                              className="w-16 h-16 rounded-full object-cover border-2 border-neutral-800 shadow-xl"
                            />
                            {/* Speaking indicator wave */}
                            {!participant.isMuted && (
                              <span className="absolute inset-0 rounded-full border border-[#00FF00]/50 animate-ping z-0 scale-125" />
                            )}
                          </div>
                        </div>
                      )}

                      {/* Participant name banner inside tile */}
                      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between bg-black/60 border border-white/5 backdrop-blur-md px-3 py-1.5 rounded-2xl z-20">
                        <span className="text-[10px] font-black text-white uppercase truncate tracking-tight">
                          {participant.displayName} {isLocal ? '(Tú)' : ''}
                        </span>
                        
                        <div className="flex gap-1.5 shrink-0">
                          {participant.isMuted ? (
                            <span className="p-1 bg-red-950/80 border border-red-900 rounded-lg text-red-500">
                              <MicOff size={10} />
                            </span>
                          ) : (
                            <span className="p-1 bg-neutral-900/80 border border-neutral-800 rounded-lg text-[#00FF00]">
                              <Mic size={10} />
                            </span>
                          )}

                          {!participant.isCameraOn && (
                            <span className="p-1 bg-neutral-900/80 border border-neutral-800 rounded-lg text-neutral-500">
                              <VideoOff size={10} />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Controls toolbar for Group Calls */}
            <div className="flex items-center justify-center gap-6 mt-4 mb-6 z-10 shrink-0">
              {/* Toggle Microphone */}
              <button
                onClick={toggleMute}
                type="button"
                className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                  isMuted 
                    ? 'bg-red-500/20 border-red-500/40 text-red-500' 
                    : 'bg-neutral-950 border-neutral-850 text-neutral-400 hover:text-white hover:border-neutral-700'
                }`}
                title={isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
                id="group_toggle_mic_btn"
              >
                {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
              </button>

              {/* Leave Call Button */}
              <button
                onClick={leaveGroupCall}
                type="button"
                className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg shadow-red-900/30 transition-all transform hover:scale-105 active:scale-95 cursor-pointer"
                title="Salir del grupo"
                id="group_leave_call_btn"
              >
                <PhoneOff size={24} />
              </button>

              {/* Toggle Camera */}
              <button
                onClick={toggleCamera}
                type="button"
                className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                  isCameraOff 
                    ? 'bg-red-500/20 border-red-500/40 text-red-500' 
                    : 'bg-neutral-950 border-neutral-850 text-neutral-400 hover:text-white hover:border-neutral-700'
                }`}
                title={isCameraOff ? 'Encender cámara' : 'Apagar cámara'}
                id="group_toggle_cam_btn"
              >
                {isCameraOff ? <VideoOff size={22} /> : <Video size={22} />}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
