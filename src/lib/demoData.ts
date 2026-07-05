import { UserProfile } from '../types';

export const DEMO_USERS: any[] = [];

export async function initializeDemoDatabase(currentUserUid?: string): Promise<void> {
  // Fake bots are completely disabled and removed as requested.
  // This function is now a no-op to avoid breaking imports.
}
