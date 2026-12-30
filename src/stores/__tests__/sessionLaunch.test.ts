// Opening Buds with a saved sign-in: straight in as the same person, whatever
// the connection does.
import { askServerAgain, storedUserId, supabase } from "@/lib/supabaseClient";
import { useSessionStore } from "@/stores/sessionStore";

jest.mock("@/lib/supabaseClient", () => ({
  supabaseConfigured: true,
  storedUserId: jest.fn(),
  askServerAgain: jest.fn(),
  supabase: { auth: { signInAnonymously: jest.fn(), getSession: jest.fn(), onAuthStateChange: jest.fn() } },
}));
const auth = jest.mocked(supabase.auth);
const saved = jest.mocked(storedUserId);
const signedIn = (id: string) => ({ data: { session: { user: { id } } }, error: null }) as never;
const failed = { data: { session: null }, error: new Error("Network request failed") } as never;
const state = () => useSessionStore.getState();
// Kept across tests: the store subscribes once.
let authChanged: (event: string, session: unknown) => void;

beforeEach(() => {
  useSessionStore.setState({ ready: false, userId: null, error: null });
  auth.signInAnonymously.mockReset();
  auth.getSession.mockReset();
  auth.onAuthStateChange.mockImplementation(((cb: typeof authChanged) => {
    authChanged = cb;
  }) as never);
});

it("opens as you before the server has answered", async () => {
  saved.mockResolvedValue("me");
  let answer!: (v: never) => void;
  auth.getSession.mockReturnValue(new Promise((r) => (answer = r)) as never);
  const init = state().init();
  await new Promise((r) => setImmediate(r));
  expect(state()).toMatchObject({ ready: true, userId: "me", error: null });
  answer(signedIn("me"));
  await init;
  expect(state()).toMatchObject({ userId: "me", error: null });
});

it("stays the same person without signal, and recovers by itself", async () => {
  saved.mockResolvedValue("me");
  auth.getSession.mockResolvedValue(failed);
  await state().init();
  expect(auth.signInAnonymously).not.toHaveBeenCalled();
  expect(state().userId).toBe("me");
  expect(state().error).toBeTruthy();
  authChanged("TOKEN_REFRESHED", { user: { id: "me" } });
  expect(state()).toMatchObject({ userId: "me", error: null });
});

it("Retry asks the server again", async () => {
  saved.mockResolvedValue("me");
  auth.getSession.mockResolvedValueOnce(failed).mockResolvedValueOnce(signedIn("me"));
  await state().init();
  expect(askServerAgain).not.toHaveBeenCalled();
  await state().init();
  expect(askServerAgain).toHaveBeenCalledTimes(1);
  expect(auth.getSession).toHaveBeenCalledTimes(2);
  expect(state().error).toBeNull();
});

it("signs in afresh only when the saved sign-in is over", async () => {
  // supabase-js removes a session the server refuses.
  saved.mockResolvedValueOnce("me").mockResolvedValue(null);
  auth.getSession.mockResolvedValue(failed);
  auth.signInAnonymously.mockResolvedValue(signedIn("new"));
  await state().init();
  expect(state()).toMatchObject({ userId: "new", error: null });
});
