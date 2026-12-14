import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  loadNameSkippedAt,
  loadProfile,
  markNameSkipped,
  saveProfile,
  type MyProfile,
} from '../db/appState';
import { queueNameSync } from '../club/nameSync';
import { recordCaught } from '../crash/recordCaught';
import type { SqlDatabase } from '../db/types';

export type ProfileContextValue = {
  /** undefined while loading; null before the hunter enters a name. */
  profile: MyProfile | null | undefined;
  save: (profile: MyProfile) => Promise<void>;
  /** The hunter chose "Skip for now" at check-in: the name prompt isn't shown there again. */
  nameSkipped: boolean;
  skipName: () => Promise<void>;
};

const ProfileContext = createContext<ProfileContextValue | null>(null);

/** The hunter's name and initials, saved in the phone's database, for any screen. */
export function useProfile(): ProfileContextValue {
  const value = useContext(ProfileContext);
  if (!value) throw new Error('useProfile must be used inside <ProfileProvider>');
  return value;
}

/** No club account: a free hunter, and screens shown without the club layer. */
const NO_ACCOUNT = () => Promise.resolve(undefined);

export function ProfileProvider({
  db,
  now = Date.now,
  signedInUserId = NO_ACCOUNT,
  children,
}: {
  db: SqlDatabase;
  now?: () => number;
  /** The signed-in club account, if any (read on the phone: club/signedIn.ts). */
  signedInUserId?: () => Promise<string | undefined>;
  children: ReactNode;
}) {
  const [profile, setProfile] = useState<MyProfile | null>();
  const [nameSkipped, setNameSkipped] = useState(false);
  useEffect(() => {
    void Promise.all([loadProfile(db), loadNameSkippedAt(db)]).then(
      ([saved, skippedAt]) => {
        setNameSkipped(skippedAt !== null);
        setProfile(saved);
      },
      (error: unknown) => {
        // Not read (a database error): no name yet, as before one was set, so no screen waits
        // for it for good; the hunter can set it again.
        recordCaught(error);
        setProfile(null);
      },
    );
  }, [db]);
  const save = useCallback(
    async (next: MyProfile) => {
      await saveProfile(db, next);
      // A signed-in member's clubs get the new name with the next club sync (offline-safe queue).
      // A free hunter's stays on the phone: nothing is queued for the club service. Not known (a
      // keystore hiccup) counts as signed out.
      const userId = await signedInUserId().catch(() => undefined);
      if (userId) await queueNameSync(db, next, userId, now());
      setProfile(next);
    },
    [db, now, signedInUserId],
  );
  const skipName = useCallback(async () => {
    await markNameSkipped(db, now());
    setNameSkipped(true);
  }, [db, now]);
  const value = useMemo(
    () => ({ profile, save, nameSkipped, skipName }),
    [profile, save, nameSkipped, skipName],
  );
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
