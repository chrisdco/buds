// The way into expo-widgets, for the widgets and the trip notification.
// Two things there kill a release build without looking like they could.

/**
 * Null and undefined fields left out, all the way down. The bridge can't
 * convert a null inside an object it was handed as "anything" and throws, so
 * a layout sees a missing field instead. (Lists keep their places: don't put
 * nulls in one.)
 */
export function withoutNulls<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutNulls) as T;
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v != null)
      .map(([k, v]) => [k, withoutNulls(v)]),
  ) as T;
}

type Reporter = { reportFatalError(error: unknown): void };

/**
 * Runs a lazy `require` so that a module that throws while loading (an APK
 * without its native part) throws here. By itself it can't be caught in a
 * release build: Metro hands the error to ErrorUtils as fatal, which closes
 * the app, before any `catch` around the `require` runs.
 */
export function loadSafely<T>(load: () => T): T {
  const reporter = (globalThis as { ErrorUtils?: Reporter }).ErrorUtils;
  if (!reporter) return load();
  const report = reporter.reportFatalError;
  let failure: { error: unknown } | null = null;
  reporter.reportFatalError = (error) => {
    failure ??= { error };
  };
  try {
    const loaded = load();
    if (failure) throw (failure as { error: unknown }).error;
    return loaded;
  } catch (e) {
    // What went wrong, not "undefined has no default" that follows from it.
    throw failure ? (failure as { error: unknown }).error : e;
  } finally {
    reporter.reportFatalError = report;
  }
}
