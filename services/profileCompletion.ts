import { getProfile } from './backend';
import type { ProfileRow } from '../types/database';

export function hasProfileDetails(profile: ProfileRow | null): boolean {
  return Boolean(
    profile &&
      (profile.program.trim() ||
        profile.location.trim() ||
        profile.bio.trim() ||
        profile.skills.some(skill => skill.trim())),
  );
}

export async function shouldPromptForProfile(
  userId: string,
  promptAlreadyCompleted: boolean,
): Promise<boolean> {
  return !promptAlreadyCompleted && !hasProfileDetails(await getProfile(userId));
}
