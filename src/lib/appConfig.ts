import AsyncStorage from "@react-native-async-storage/async-storage";

import { supabase, supabaseConfigured } from "@/lib/supabaseClient";

/**
 * Settings we can change without a release (Supabase `app_config`, one row
 * per top-level key). Every field is read on its own with a default, so a
 * bad or missing value only falls back that field; the app never depends
 * on this loading. Read sync via getAppConfig(); refreshed once at launch,
 * last good copy cached for offline starts. Hand-written rather than a
 * schema library: two booleans don't justify ~800 KB of bundle.
 */
export type AppConfig = {
  routing: {
    /** Route through the `route` Edge Function before the direct chain. */
    proxy: boolean;
  };
  routeView: {
    /** Phase 1 lenses: chips, tiers by lens, lens camera (route-view 10). */
    lenses: boolean;
  };
  photos: {
    /** Trip photos: only once the server can clean up after itself (0023). */
    on: boolean;
  };
  talk: {
    /** Hold to talk. Here so it can be turned off for everyone at once. */
    on: boolean;
  };
};

const CACHE_KEY = "app_config_v1";

function section(raw: unknown, key: string): Record<string, unknown> {
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>)[key] : undefined;
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

export function parseAppConfig(raw: unknown): AppConfig {
  return {
    routing: { proxy: bool(section(raw, "routing").proxy, true) },
    routeView: { lenses: bool(section(raw, "routeView").lenses, true) },
    photos: { on: typeof section(raw, "photos").url === "string" },
    talk: { on: bool(section(raw, "talk").on, true) },
  };
}

let current: AppConfig = parseAppConfig({});

export function getAppConfig(): AppConfig {
  return current;
}

/** Test seam. */
export function setAppConfigForTest(cfg: unknown): void {
  current = parseAppConfig(cfg);
}

/** The last good copy, from the phone: safe to read while launching. */
export async function loadSavedConfig(): Promise<void> {
  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY);
    if (cached) current = parseAppConfig(JSON.parse(cached));
  } catch {
    // corrupt cache: keep defaults
  }
}

export async function loadAppConfig(): Promise<void> {
  await loadSavedConfig();
  if (!supabaseConfigured) return;
  try {
    const { data, error } = await supabase.from("app_config").select("key, value");
    if (error || !data) return;
    const raw = Object.fromEntries(data.map((r) => [r.key, r.value]));
    current = parseAppConfig(raw);
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(raw));
  } catch {
    // offline: cached or default config stays
  }
}
