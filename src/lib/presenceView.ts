import { usePresence } from "@playhtml/react";
import { useMemo } from "react";

/** @playhtml/react 3 types each presence view as `{ isMe, cursor, ... } &
 *  Partial<Record<Channel, Payload>>`, so the payload sits under the channel
 *  name. This repo's consumers (Ghosts, Hud, presenceGeo, togetherPresence,
 *  useNowModel) read the payload fields directly off the view, so this hook
 *  flattens each view once: payload fields first, then `isMe`. When a view
 *  carries no entry for the channel (a peer that has not published yet) the
 *  payload is simply empty, which every consumer's own guard already treats
 *  as "not published yet". */
export type FlatView<P> = Partial<P> & { isMe: boolean };

export function usePresenceFlat<P extends Record<string, unknown>>(channel: string) {
  const { presences, setMyPresence, myIdentity } = usePresence<string, P>(channel);
  const flat = useMemo(() => {
    const out = new Map<string, FlatView<P>>();
    for (const [pid, view] of presences) {
      const payload = (view as Record<string, unknown>)[channel];
      out.set(pid, { ...((payload && typeof payload === "object" ? payload : view) as Partial<P>), isMe: view.isMe });
    }
    return out;
  }, [presences, channel]);
  return { presences: flat, setMyPresence, myIdentity };
}
