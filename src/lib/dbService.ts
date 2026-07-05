import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  limit, 
  arrayUnion, 
  arrayRemove,
  Timestamp,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import { UserProfile, Post, FriendRequest, ChatMessage } from '../types';

// Helper to generate a random room ID or conversation ID between two users
export function getConversationId(uid1: string, uid2: string): string {
  return uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`;
}

// ----------------------------------------
// USER PROFILE SERVICES
// ----------------------------------------

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const docRef = doc(db, 'users', uid);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return docSnap.data() as UserProfile;
    }
    return null;
  } catch (error) {
    console.error('Error fetching user profile:', error);
    return null;
  }
}

export async function checkUsernameUnique(username: string, excludeUid?: string): Promise<boolean> {
  try {
    const cleanUsername = username.trim().toLowerCase().replace('@', '');
    if (!cleanUsername) return false;

    const q = query(collection(db, 'users'), where('username', '==', cleanUsername));
    const querySnapshot = await getDocs(q);
    
    if (querySnapshot.empty) return true;
    
    if (excludeUid) {
      // If there are results, check if they belong to the current user
      const doc = querySnapshot.docs[0];
      return doc.id === excludeUid;
    }
    return false;
  } catch (error) {
    console.error('Error checking username uniqueness:', error);
    return false;
  }
}

export async function createUserProfile(profile: UserProfile): Promise<void> {
  try {
    const docRef = doc(db, 'users', profile.uid);
    await setDoc(docRef, {
      ...profile,
      username: profile.username.trim().toLowerCase().replace('@', '')
    });
  } catch (error) {
    console.error('Error creating user profile:', error);
    throw error;
  }
}

export async function updateUserProfile(uid: string, data: Partial<UserProfile>): Promise<void> {
  try {
    const docRef = doc(db, 'users', uid);
    if (data.username) {
      data.username = data.username.trim().toLowerCase().replace('@', '');
    }
    await updateDoc(docRef, data);
  } catch (error) {
    console.error('Error updating user profile:', error);
    throw error;
  }
}

export async function searchUsers(searchQuery: string, currentUid: string): Promise<UserProfile[]> {
  try {
    const cleanQuery = searchQuery.trim().toLowerCase().replace('@', '');
    if (!cleanQuery) return [];

    // Simple client-side filtering after fetching to make it highly responsive
    const querySnapshot = await getDocs(collection(db, 'users'));
    const results: UserProfile[] = [];

    querySnapshot.forEach((doc) => {
      const user = doc.data() as UserProfile;
      if (user.uid !== currentUid) {
        const usernameMatch = user.username.toLowerCase().includes(cleanQuery);
        const nameMatch = user.displayName.toLowerCase().includes(cleanQuery);
        if (usernameMatch || nameMatch) {
          results.push(user);
        }
      }
    });

    return results;
  } catch (error) {
    console.error('Error searching users:', error);
    return [];
  }
}

// ----------------------------------------
// FRIEND REQUESTS & FRIENDS SERVICES
// ----------------------------------------

export async function sendFriendRequest(sender: UserProfile, receiver: UserProfile): Promise<void> {
  try {
    const requestId = `${sender.uid}_to_${receiver.uid}`;
    const docRef = doc(db, 'friendRequests', requestId);
    
    const requestData: FriendRequest = {
      id: requestId,
      senderId: sender.uid,
      senderUsername: sender.username,
      senderDisplayName: sender.displayName,
      senderPhoto: sender.photoUrl,
      receiverId: receiver.uid,
      receiverUsername: receiver.username,
      receiverDisplayName: receiver.displayName,
      receiverPhoto: receiver.photoUrl,
      status: 'pending',
      timestamp: Timestamp.now()
    };

    await setDoc(docRef, requestData);
  } catch (error) {
    console.error('Error sending friend request:', error);
    throw error;
  }
}

export function subscribeToFriendRequests(uid: string, callback: (requests: FriendRequest[]) => void) {
  const q = query(
    collection(db, 'friendRequests'),
    where('receiverId', '==', uid),
    where('status', '==', 'pending')
  );

  return onSnapshot(q, (snapshot) => {
    const requests: FriendRequest[] = [];
    snapshot.forEach((doc) => {
      requests.push({ id: doc.id, ...doc.data() } as FriendRequest);
    });
    callback(requests);
  });
}

export async function respondToFriendRequest(
  request: FriendRequest, 
  status: 'accepted' | 'declined'
): Promise<void> {
  try {
    const requestRef = doc(db, 'friendRequests', request.id);
    
    if (status === 'accepted') {
      // Add mutual friends inside users documents
      const batch = writeBatch(db);
      
      batch.update(doc(db, 'users', request.senderId), {
        friends: arrayUnion(request.receiverId)
      });
      
      batch.update(doc(db, 'users', request.receiverId), {
        friends: arrayUnion(request.senderId)
      });
      
      batch.update(requestRef, { status: 'accepted' });
      await batch.commit();
    } else {
      await updateDoc(requestRef, { status: 'declined' });
    }
  } catch (error) {
    console.error('Error responding to friend request:', error);
    throw error;
  }
}

export async function removeFriend(uid: string, friendUid: string): Promise<void> {
  try {
    // 1. Update our own profile
    const myUserRef = doc(db, 'users', uid);
    await updateDoc(myUserRef, {
      friends: arrayRemove(friendUid)
    });

    // 2. Try to update the other user's profile (it might not exist or might be restricted)
    try {
      const friendUserRef = doc(db, 'users', friendUid);
      const friendSnap = await getDoc(friendUserRef);
      if (friendSnap.exists()) {
        await updateDoc(friendUserRef, {
          friends: arrayRemove(uid)
        });
      }
    } catch (err) {
      console.warn('Could not update friend user document:', err);
    }

    // 3. Delete any mutual friend requests to allow re-requesting
    try {
      const reqId1 = `${uid}_to_${friendUid}`;
      const reqId2 = `${friendUid}_to_${uid}`;
      await deleteDoc(doc(db, 'friendRequests', reqId1));
      await deleteDoc(doc(db, 'friendRequests', reqId2));
    } catch (err) {
      console.warn('Could not delete friend requests:', err);
    }
  } catch (error) {
    console.error('Error removing friend:', error);
    throw error;
  }
}

// ----------------------------------------
// POSTS (EPHEMERAL MOMENTS)
// ----------------------------------------

export async function createPost(postData: Omit<Post, 'id' | 'timestamp' | 'reactions' | 'viewedBy'>): Promise<string> {
  try {
    const postCol = collection(db, 'posts');
    const docRef = await addDoc(postCol, {
      ...postData,
      timestamp: Timestamp.now(),
      viewedBy: [],
      reactions: {},
      viewsCount: {}
    });
    return docRef.id;
  } catch (error) {
    console.error('Error creating post:', error);
    throw error;
  }
}

export async function deletePost(postId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (error) {
    console.error('Error deleting post:', error);
    throw error;
  }
}

export function subscribeToFeed(uid: string, friendUids: string[], callback: (posts: Post[]) => void) {
  // We can include our own posts as well
  const uidsToFetch = [uid, ...friendUids];
  
  // Note: Firestore 'in' query supports up to 30 items, which is perfect for ZixiVibe (close friends)
  const q = query(
    collection(db, 'posts'),
    where('uid', 'in', uidsToFetch),
    orderBy('timestamp', 'desc')
  );

  return onSnapshot(q, (snapshot) => {
    const now = new Date();
    const posts: Post[] = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      const expiresAtDate = new Date(data.expiresAt);
      
      // Check expiration duration (must not be expired yet)
      const isExpired = now > expiresAtDate;
      
      if (!isExpired) {
        posts.push({
          id: docSnap.id,
          ...data
        } as Post);
      }
    });

    callback(posts);
  });
}

export async function markPostAsViewed(postId: string, uid: string): Promise<void> {
  try {
    const postRef = doc(db, 'posts', postId);
    const postSnap = await getDoc(postRef);
    if (postSnap.exists()) {
      const data = postSnap.data() as Post;
      const viewsCount = data.viewsCount || {};
      const currentViews = viewsCount[uid] || 0;
      const newViews = currentViews + 1;
      
      const limit = data.viewLimit || 1;
      
      const updatedViewsCount = {
        ...viewsCount,
        [uid]: newViews
      };
      
      const updates: any = {
        viewsCount: updatedViewsCount
      };
      
      // If views exceed or meet limit, add to viewedBy so it disappears from feed
      if (newViews >= limit) {
        updates.viewedBy = arrayUnion(uid);
      }
      
      await updateDoc(postRef, updates);
    }
  } catch (error) {
    console.error('Error marking post as viewed:', error);
  }
}

export async function addPostReaction(postId: string, uid: string, emoji: string): Promise<void> {
  try {
    const postRef = doc(db, 'posts', postId);
    await updateDoc(postRef, {
      [`reactions.${uid}`]: emoji
    });
  } catch (error) {
    console.error('Error adding post reaction:', error);
    throw error;
  }
}

// ----------------------------------------
// PRIVATE RESPONSE MESSAGES
// ----------------------------------------

export async function sendChatMessage(
  senderId: string,
  receiverId: string,
  text: string,
  photoRef: ChatMessage['photoRef']
): Promise<void> {
  try {
    const convId = getConversationId(senderId, receiverId);
    const messagesCol = collection(db, 'messages', convId, 'messages');
    
    const messageData = {
      conversationId: convId,
      senderId,
      receiverId,
      text: text.trim(),
      photoRef,
      timestamp: Timestamp.now(),
      read: false
    };

    await addDoc(messagesCol, messageData);
  } catch (error) {
    console.error('Error sending chat message:', error);
    throw error;
  }
}

export function subscribeToMessages(senderId: string, receiverId: string, callback: (messages: ChatMessage[]) => void) {
  const convId = getConversationId(senderId, receiverId);
  const q = query(
    collection(db, 'messages', convId, 'messages'),
    orderBy('timestamp', 'asc')
  );

  return onSnapshot(q, (snapshot) => {
    const messages: ChatMessage[] = [];
    snapshot.forEach((docSnap) => {
      messages.push({
        id: docSnap.id,
        ...docSnap.data()
      } as ChatMessage);
    });
    callback(messages);
  });
}

// Subscribe to active chats list for a user
export function subscribeToChatsList(uid: string, callback: (chats: { friendId: string; lastMessage?: ChatMessage }[]) => void) {
  // Since we cannot easily do dynamic OR joins in onSnapshot without multiple listeners,
  // we can listen to the users friends list, and fetch the last message from each conversation thread.
  const userRef = doc(db, 'users', uid);
  
  return onSnapshot(userRef, async (userDoc) => {
    if (!userDoc.exists()) return callback([]);
    const userData = userDoc.data() as UserProfile;
    const friends = userData.friends || [];
    
    if (friends.length === 0) {
      return callback([]);
    }

    const chats: { friendId: string; lastMessage?: ChatMessage }[] = friends.map(fid => ({ friendId: fid }));
    
    // We notify immediately, and then attach sub-listeners to update them with lastMessage in real-time
    callback(chats);
  });
}

// Listen to any incoming unread messages across all active friends
export function subscribeToUnreadCount(uid: string, friendIds: string[], callback: (count: number) => void) {
  if (friendIds.length === 0) {
    callback(0);
    return () => {};
  }

  const unsubscribes: (() => void)[] = [];
  const unreadCounts: { [friendId: string]: number } = {};

  friendIds.forEach((friendId) => {
    const convId = getConversationId(uid, friendId);
    const q = query(
      collection(db, 'messages', convId, 'messages'),
      where('receiverId', '==', uid),
      where('read', '==', false)
    );

    const unsub = onSnapshot(q, (snapshot) => {
      unreadCounts[friendId] = snapshot.size;
      const total = Object.values(unreadCounts).reduce((sum, count) => sum + count, 0);
      callback(total);
    });

    unsubscribes.push(unsub);
  });

  return () => {
    unsubscribes.forEach(unsub => unsub());
  };
}

export async function markMessagesAsRead(myUid: string, friendUid: string): Promise<void> {
  try {
    const convId = getConversationId(myUid, friendUid);
    const q = query(
      collection(db, 'messages', convId, 'messages'),
      where('receiverId', '==', myUid),
      where('read', '==', false)
    );
    
    const querySnapshot = await getDocs(q);
    const batch = writeBatch(db);
    
    querySnapshot.forEach((docSnap) => {
      batch.update(doc(db, 'messages', convId, 'messages', docSnap.id), { read: true });
    });
    
    await batch.commit();
  } catch (error) {
    console.error('Error marking messages as read:', error);
  }
}

// ----------------------------------------
// CASCADE USER DELETION
// ----------------------------------------

export async function deleteUserAccount(uid: string): Promise<void> {
  try {
    const userRef = doc(db, 'users', uid);
    const userDoc = await getDoc(userRef);
    if (!userDoc.exists()) return;
    const userData = userDoc.data() as UserProfile;
    const friends = userData.friends || [];

    const batch = writeBatch(db);

    // Remove this user from friends lists
    friends.forEach((friendId) => {
      batch.update(doc(db, 'users', friendId), {
        friends: arrayRemove(uid)
      });
    });

    // Delete user profile
    batch.delete(userRef);

    // Delete posts by user
    const postsQuery = query(collection(db, 'posts'), where('uid', '==', uid));
    const postsSnap = await getDocs(postsQuery);
    postsSnap.forEach((docSnap) => {
      batch.delete(doc(db, 'posts', docSnap.id));
    });

    // Delete pending friend requests sent or received by user
    const reqsQuery1 = query(collection(db, 'friendRequests'), where('senderId', '==', uid));
    const reqsQuery2 = query(collection(db, 'friendRequests'), where('receiverId', '==', uid));
    
    const [reqsSnap1, reqsSnap2] = await Promise.all([
      getDocs(reqsQuery1),
      getDocs(reqsQuery2)
    ]);

    reqsSnap1.forEach((docSnap) => batch.delete(doc(db, 'friendRequests', docSnap.id)));
    reqsSnap2.forEach((docSnap) => batch.delete(doc(db, 'friendRequests', docSnap.id)));

    await batch.commit();
  } catch (error) {
    console.error('Error deleting user account cascades:', error);
    throw error;
  }
}

// ----------------------------------------
// BEST FRIENDS & PHOTO REACTIONS
// ----------------------------------------

export async function toggleBestFriend(myUid: string, friendUid: string, isBest: boolean): Promise<void> {
  try {
    const userRef = doc(db, 'users', myUid);
    if (isBest) {
      await updateDoc(userRef, {
        bestFriends: arrayUnion(friendUid)
      });
    } else {
      await updateDoc(userRef, {
        bestFriends: arrayRemove(friendUid)
      });
    }
  } catch (error) {
    console.error('Error toggling best friend:', error);
    throw error;
  }
}

export async function addPostPhotoReaction(
  postId: string,
  uid: string,
  imageUrl: string,
  emoji?: string
): Promise<void> {
  try {
    const postRef = doc(db, 'posts', postId);
    await updateDoc(postRef, {
      [`photoReactions.${uid}`]: {
        imageUrl,
        emoji: emoji || '',
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('Error adding photo reaction:', error);
    throw error;
  }
}

export async function fetchUserPostHistory(uid: string): Promise<Post[]> {
  try {
    const q = query(
      collection(db, 'posts'),
      where('uid', '==', uid),
      orderBy('timestamp', 'desc')
    );
    const querySnapshot = await getDocs(q);
    const posts: Post[] = [];
    querySnapshot.forEach((docSnap) => {
      posts.push({
        id: docSnap.id,
        ...docSnap.data()
      } as Post);
    });
    return posts;
  } catch (error) {
    console.error('Error fetching user post history:', error);
    return [];
  }
}

// ----------------------------------------
// FRIEND GROUPS SERVICES
// ----------------------------------------

export interface FriendGroup {
  id: string;
  name: string;
  members: string[]; // UIDs of friends
  createdBy: string;
  createdAt: string;
  admins?: string[]; // Array of admin user IDs
  photoUrl?: string; // Group photo
  ephemeralDays?: number; // Message disappearing threshold in days
}

export async function createFriendGroup(name: string, members: string[], createdBy: string, photoUrl?: string): Promise<string> {
  try {
    const groupsCol = collection(db, 'friendGroups');
    const docRef = await addDoc(groupsCol, {
      name: name.trim(),
      members: [createdBy, ...members], // Creator is always a member
      createdBy,
      createdAt: new Date().toISOString(),
      admins: [createdBy], // Default admin is the creator
      photoUrl: photoUrl || '',
      ephemeralDays: 0 // Default is Off (no disappearing)
    });
    return docRef.id;
  } catch (error) {
    console.error('Error creating friend group:', error);
    throw error;
  }
}

export async function updateFriendGroup(groupId: string, name: string, members: string[]): Promise<void> {
  try {
    const groupRef = doc(db, 'friendGroups', groupId);
    await updateDoc(groupRef, {
      name: name.trim(),
      members
    });
  } catch (error) {
    console.error('Error updating friend group:', error);
    throw error;
  }
}

export async function updateFriendGroupFull(
  groupId: string,
  data: {
    name?: string;
    members?: string[];
    admins?: string[];
    photoUrl?: string;
    ephemeralDays?: number;
  }
): Promise<void> {
  try {
    const groupRef = doc(db, 'friendGroups', groupId);
    await updateDoc(groupRef, data);
  } catch (error) {
    console.error('Error updating group details:', error);
    throw error;
  }
}

export async function deleteFriendGroup(groupId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendGroups', groupId));
  } catch (error) {
    console.error('Error deleting friend group:', error);
    throw error;
  }
}

export function subscribeToFriendGroups(uid: string, callback: (groups: FriendGroup[]) => void) {
  const q = query(
    collection(db, 'friendGroups'),
    where('members', 'array-contains', uid)
  );

  return onSnapshot(q, (snapshot) => {
    const groups: FriendGroup[] = [];
    snapshot.forEach((docSnap) => {
      groups.push({
        id: docSnap.id,
        ...docSnap.data()
      } as FriendGroup);
    });
    callback(groups);
  });
}

export async function sendAiChatMessage(
  convId: string,
  text: string
): Promise<void> {
  try {
    const messagesCol = collection(db, 'messages', convId, 'messages');
    const messageData = {
      conversationId: convId,
      senderId: 'ZixiAI',
      receiverId: 'group',
      text: text.trim(),
      photoRef: null,
      timestamp: Timestamp.now(),
      read: false
    };
    await addDoc(messagesCol, messageData);
  } catch (error) {
    console.error('Error sending AI chat message:', error);
    throw error;
  }
}

export async function sendGroupChatMessage(
  groupId: string,
  senderId: string,
  text: string,
  photoRef: ChatMessage['photoRef']
): Promise<void> {
  try {
    const messagesCol = collection(db, 'messages', groupId, 'messages');
    const messageData = {
      conversationId: groupId,
      senderId,
      receiverId: 'group',
      text: text.trim(),
      photoRef,
      timestamp: Timestamp.now(),
      read: false
    };
    await addDoc(messagesCol, messageData);
  } catch (error) {
    console.error('Error sending group chat message:', error);
    throw error;
  }
}

export function subscribeToGroupMessages(
  groupId: string,
  callback: (messages: ChatMessage[]) => void
) {
  const q = query(
    collection(db, 'messages', groupId, 'messages'),
    orderBy('timestamp', 'asc'),
    limit(100)
  );

  return onSnapshot(q, (snapshot) => {
    const messages: ChatMessage[] = [];
    snapshot.forEach((docSnap) => {
      messages.push({ id: docSnap.id, ...docSnap.data() } as ChatMessage);
    });
    callback(messages);
  });
}

export function subscribeToConversationSettings(convId: string, callback: (settings: { ephemeralDays?: number }) => void) {
  const docRef = doc(db, 'conversations', convId);
  return onSnapshot(docRef, (snap) => {
    if (snap.exists()) {
      callback(snap.data() as { ephemeralDays?: number });
    } else {
      callback({ ephemeralDays: 0 });
    }
  });
}

export async function updateConversationSettings(convId: string, ephemeralDays: number): Promise<void> {
  const docRef = doc(db, 'conversations', convId);
  await setDoc(docRef, { ephemeralDays }, { merge: true });
}

