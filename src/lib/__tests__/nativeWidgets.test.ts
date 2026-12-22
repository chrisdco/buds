import { loadSafely, withoutNulls } from "../nativeWidgets";

describe("withoutNulls", () => {
  it("leaves out empty fields at every depth and keeps the rest", () => {
    expect(withoutNulls({ views: [{ untilMs: null, side: undefined, foot: "", at: 0, on: false, dots: [{ a: null, b: 1 }] }] })).toEqual({
      views: [{ foot: "", at: 0, on: false, dots: [{ b: 1 }] }],
    });
    expect("untilMs" in withoutNulls({ untilMs: null })).toBe(false);
  });
});

describe("loadSafely", () => {
  const g = globalThis as { ErrorUtils?: { reportFatalError(e: unknown): void } };
  const before = g.ErrorUtils;
  const fatal = jest.fn();
  beforeEach(() => {
    fatal.mockClear();
    g.ErrorUtils = { reportFatalError: fatal };
  });
  afterAll(() => {
    g.ErrorUtils = before;
  });

  /** What Metro does in a release build when a module throws as it loads. */
  const metroRequire = (error: Error | null): { default: string } => {
    if (!error) return { default: "ok" };
    g.ErrorUtils!.reportFatalError(error);
    return undefined as never;
  };

  it("throws the module's own error instead of closing the app", () => {
    expect(() => loadSafely(() => metroRequire(new Error("no native part")).default)).toThrow("no native part");
    expect(() => loadSafely(() => metroRequire(new Error("no native part")))).toThrow("no native part");
    expect(fatal).not.toHaveBeenCalled();
  });

  it("puts the reporter back, loaded or not", () => {
    expect(loadSafely(() => metroRequire(null).default)).toBe("ok");
    expect(() => loadSafely(() => metroRequire(new Error("x")))).toThrow();
    expect(g.ErrorUtils!.reportFatalError).toBe(fatal);
  });
});
