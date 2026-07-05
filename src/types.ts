export interface UserProfile {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  photoUrl: string;
  friends: string[];
  bestFriends?: string[]; // Best friends list
  streak: number;
  lastPostedDate?: string; // YYYY-MM-DD
  usernameLastChanged?: string; // ISO string
  createdAt: string;
  settings: {
    expiresDuration: number; // in hours (12 to 24)
    maxViews?: number; // 1 to 5 times friends can view your image
    pushNotifications: {
      photos: boolean;
      messages: boolean;
      requests: boolean;
    };
    privacyRequests: 'anyone' | 'friends-of-friends';
  };
}

export interface Post {
  id: string;
  uid: string;
  username: string;
  displayName: string;
  userPhoto: string;
  imageUrl: string; // Base64 data URL
  timestamp: any; // Firestore Timestamp or number
  createdAtStr: string; // ISO string
  expiresAt: string; // ISO string
  viewedBy: string[]; // UIDs of friends who viewed this post
  reactions: { [uid: string]: string }; // Map of uid -> emoji
  photoReactions?: { [uid: string]: { imageUrl: string; emoji?: string; timestamp: string } }; // Photo-based reaction
  viewLimit?: number; // 1 to 5 times friends can view
  viewsCount?: { [uid: string]: number }; // Map of friend uid -> number of views
  onlyBestFriends?: boolean; // Best Friends only post
  overlayText?: string; // Text overlay
  overlayFont?: string;
  overlayPosition?: string;
  overlayColor?: string; // Color code
  overlayX?: number; // x percentage position (0-100)
  overlayY?: number; // y percentage position (0-100)
  overlayRotation?: number; // rotation in degrees (-180 to 180)
  overlaySize?: number; // font size in px
  overlayBg?: string; // none, dark-pill, light-pill, translucent, green-pill
  overlayRounding?: number; // border radius in px
  overlayBorder?: string; // none, neon, white, dashed, red, solid
  overlayGlow?: string; // none, white-glow, neon-glow, red-glow
  isCollage?: boolean; // Is weekly memory collage
  isMemoryRepost?: boolean; // Is a memory repost
}

export interface FriendRequest {
  id: string;
  senderId: string;
  senderUsername: string;
  senderDisplayName: string;
  senderPhoto: string;
  receiverId: string;
  receiverUsername?: string;
  receiverDisplayName?: string;
  receiverPhoto?: string;
  status: 'pending' | 'accepted' | 'declined';
  timestamp: any;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  receiverId: string;
  text: string;
  photoRef: {
    postId: string;
    imageUrl: string;
  } | null;
  timestamp: any;
  read: boolean;
}

export interface NotificationItem {
  id: string;
  type: 'post' | 'message' | 'request';
  title: string;
  body: string;
  timestamp: number;
}

export interface WebRtcCall {
  id: string;
  callerId: string;
  callerName: string;
  callerPhoto: string;
  calleeId: string;
  status: 'dialing' | 'ringing' | 'connected' | 'rejected' | 'ended';
  createdAt: any;
  offer?: { sdp: string; type: string };
  answer?: { sdp: string; type: string };
}

