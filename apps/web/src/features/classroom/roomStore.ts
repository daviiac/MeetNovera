import { useMemo } from 'react';
import { create } from 'zustand';
import {
  canDraw,
  roleOf,
  type ParticipantPatch,
  type ParticipantState,
  type Role,
  type RoomSnapshot,
  type RoomState,
} from '@novera/shared';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting';

interface RoomStore {
  status: ConnectionStatus;
  selfId: string | null;
  room: RoomState | null;
  participants: Record<string, ParticipantState>;
  setStatus: (status: ConnectionStatus) => void;
  applySnapshot: (snapshot: RoomSnapshot) => void;
  patchRoom: (patch: Partial<RoomState>) => void;
  upsertParticipant: (participant: ParticipantState) => void;
  patchParticipants: (patches: ParticipantPatch[]) => void;
  removeParticipant: (id: string) => void;
  reset: () => void;
}

const initial = { status: 'connecting' as ConnectionStatus, selfId: null, room: null, participants: {} };

/** Estado reativo da sala (o quadro fica fora daqui — ver BoardModel). */
export const useRoomStore = create<RoomStore>((set) => ({
  ...initial,
  setStatus: (status) => set({ status }),
  applySnapshot: (snapshot) =>
    set({
      status: 'live',
      selfId: snapshot.selfId,
      room: snapshot.room,
      participants: Object.fromEntries(snapshot.participants.map((p) => [p.id, p])),
    }),
  patchRoom: (patch) => set((st) => (st.room ? { room: { ...st.room, ...patch } } : st)),
  upsertParticipant: (participant) => set((st) => ({ participants: { ...st.participants, [participant.id]: participant } })),
  patchParticipants: (patches) =>
    set((st) => {
      const participants = { ...st.participants };
      for (const { id, ...rest } of patches) {
        if (participants[id]) participants[id] = { ...participants[id], ...rest };
      }
      return { participants };
    }),
  removeParticipant: (id) =>
    set((st) => {
      const { [id]: _removed, ...participants } = st.participants;
      return { participants };
    }),
  reset: () => set(initial),
}));

// ---------- seletores derivados ----------

export function useSelf(): ParticipantState | null {
  return useRoomStore((st) => (st.selfId ? (st.participants[st.selfId] ?? null) : null));
}

export function useSelfRole(): Role {
  return useRoomStore((st) => (st.selfId ? roleOf(st.selfId, st.room?.hostId ?? null) : 'participant'));
}

export function useCanDraw(): boolean {
  return useRoomStore((st) => {
    const self = st.selfId ? st.participants[st.selfId] : undefined;
    if (!self || !st.room) return false;
    return canDraw(roleOf(self.id, st.room.hostId), self.boardAccess, st.room);
  });
}

/** Fila de mãos por ordem de chegada. */
export function useHandQueue(): ParticipantState[] {
  const participants = useRoomStore((st) => st.participants);
  return useMemo(
    () =>
      Object.values(participants)
        .filter((p) => p.handRaisedAt !== null)
        .sort((a, b) => a.handRaisedAt! - b.handRaisedAt!),
    [participants],
  );
}

export function useParticipantList(): ParticipantState[] {
  const participants = useRoomStore((st) => st.participants);
  return useMemo(() => Object.values(participants), [participants]);
}
