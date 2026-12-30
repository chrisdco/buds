import { supabase } from "@/lib/supabaseClient";
import { useSessionStore } from "@/stores/sessionStore";

jest.mock("@/lib/supabaseClient", () => ({
  supabaseConfigured: true,
  askServerAgain: jest.fn(),
  storedUserId: jest.fn(async () => null),
  supabase: { auth: { signOut: jest.fn(), signInAnonymously: jest.fn(), getSession: jest.fn(), onAuthStateChange: jest.fn() } },
}));
const auth = jest.mocked(supabase.auth);
const session = (id: string) => ({ data: { session: { user: { id } } }, error: null }) as never;

it("a reset that loses its connection halfway can connect again", async () => {
  useSessionStore.setState({ ready: true, userId: "old", error: null });
  auth.signInAnonymously.mockResolvedValueOnce({ data: { session: null }, error: new Error("offline") } as never);
  await expect(useSessionStore.getState().resetIdentity()).rejects.toThrow("offline");
  // The old id is signed out: keeping it would make init() skip.
  expect(useSessionStore.getState().userId).toBeNull();
  expect(useSessionStore.getState().error).toBeTruthy();

  auth.getSession.mockResolvedValue({ data: { session: null } } as never);
  auth.signInAnonymously.mockResolvedValueOnce(session("new"));
  await useSessionStore.getState().init();
  expect(useSessionStore.getState()).toMatchObject({ userId: "new", error: null });
});
