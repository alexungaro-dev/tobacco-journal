import { useEffect, useState } from "react";
import { supabase } from "./client";
import { readProfile, type ProfileNames } from "./profile";

type ProfileState = { owner: string; names?: ProfileNames; error?: true };

export function useProfileNames(owner: string | undefined) {
  const [state, setState] = useState<ProfileState>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!owner || !supabase) {
      setState(undefined);
      return;
    }
    let active = true;
    setState({ owner });
    void readProfile(supabase, owner).then(
      (names) => { if (active) setState({ owner, names }); },
      () => { if (active) setState({ owner, error: true }); },
    );
    return () => { active = false; };
  }, [owner, attempt]);

  return {
    current: state?.owner === owner ? state : undefined,
    retry: () => setAttempt((value) => value + 1),
    saved: (profileOwner: string, names: ProfileNames) =>
      setState((current) => current?.owner === profileOwner ? { owner: profileOwner, names } : current),
  };
}
