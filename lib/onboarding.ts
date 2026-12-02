import { createContext } from 'react';

export type ProfilePromptOutcome = 'saved' | 'skipped';

export const ProfilePromptContext = createContext<
  ((outcome: ProfilePromptOutcome) => Promise<void>) | null
>(null);
