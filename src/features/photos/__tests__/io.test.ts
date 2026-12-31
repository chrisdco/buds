import { fetchThumb } from "@/features/photos/io";

const mockDownload = jest.fn();
jest.mock("expo-file-system", () => {
  const files = new Set<string>();
  class Entry {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === "string" ? p : p.uri)).join("/");
    }
    get name() {
      return this.uri.split("/").pop();
    }
    get exists() {
      return files.has(this.uri);
    }
    create() {
      files.add(this.uri);
    }
    async move(to: Entry) {
      files.add(to.uri);
    }
    static downloadFileAsync = (...a: unknown[]) => mockDownload(...a);
  }
  return { File: Entry, Directory: Entry, Paths: { document: "doc", cache: "cache" } };
});
jest.mock("expo-image-manipulator", () => ({ ImageManipulator: {}, SaveFormat: {} }));
jest.mock("expo-media-library", () => ({ Asset: {}, requestPermissionsAsync: jest.fn() }));
jest.mock("@/lib/supabaseClient", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } },
}));

it("downloads a photo once when two places ask at the same time", async () => {
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??= "key";
  mockDownload.mockImplementation(() => new Promise((r) => setTimeout(r, 10)));
  const [a, b] = await Promise.all([fetchThumb("r", "p"), fetchThumb("r", "p")]);
  expect(a).toBe("doc/photos/r/p_t.jpg");
  expect(b).toBe(a);
  expect(mockDownload).toHaveBeenCalledTimes(1);
});
