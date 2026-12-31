import { roomsRpc } from "@/services/rpc/rooms";
import { useMembersStore } from "@/stores/membersStore";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";

/**
 * Turns your sharing on or off, here too as soon as the server agrees. The
 * live update can be late or missed on a weak signal, and until then this
 * phone would keep saving positions the server refuses.
 */
export async function setMySharing(roomId: string, sharing: boolean) {
  const res = await roomsRpc.setSharing(roomId, sharing);
  const me = useSessionStore.getState().userId;
  if (res.ok && me && useRoomStore.getState().room?.id === roomId) {
    useMembersStore.setState((s) =>
      s.members[me] ? { members: { ...s.members, [me]: { ...s.members[me], sharing } } } : s,
    );
  }
  return res;
}
