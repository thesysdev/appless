/**
 * The app talks to OpenUI Cloud (https://api.thesys.dev/v1) by default, and
 * can be pointed at any OpenAI-compatible server (e.g. local OUI-1/vLLM) via
 * EXPO_PUBLIC_MODEL_BASE_URL. Keys resolve from EXPO_PUBLIC_THESYS_API_KEY /
 * EXPO_PUBLIC_MODEL_API_KEY at build time or are entered on-device.
 */
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

export const MODEL_BASE_URL: string = (
  process.env.EXPO_PUBLIC_MODEL_BASE_URL?.trim() || "https://api.thesys.dev/v1"
).replace(/\/+$/, "");
export const APPLESS_MODEL =
  process.env.EXPO_PUBLIC_APPLESS_MODEL?.trim() || "google/gemma-4-31b-it";
export const MODEL_AUTH_REQUIRED = process.env.EXPO_PUBLIC_MODEL_AUTH_REQUIRED
  ? process.env.EXPO_PUBLIC_MODEL_AUTH_REQUIRED === "1"
  : MODEL_BASE_URL.startsWith("https://api.thesys.dev");

function integerSetting(value: string | undefined, fallback: number, min: number, max: number) {
  const n = value?.trim() ? Number(value) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

export const APPLESS_MAX_TOKENS = integerSetting(process.env.EXPO_PUBLIC_APPLESS_MAX_TOKENS, 4096, 1, 16384);
/** Number of predicted destinations to generate per screen; zero disables it. */
export const APPLESS_PREFETCH_LIMIT = integerSetting(
  process.env.EXPO_PUBLIC_APPLESS_PREFETCH_LIMIT, 1, 0, 6,
);

/** Optional tool keys - features degrade gracefully when absent. */
export const UNSPLASH_ACCESS_KEY = process.env.EXPO_PUBLIC_UNSPLASH_ACCESS_KEY;
export const EXA_API_KEY = process.env.EXPO_PUBLIC_EXA_API_KEY;

// SecureStore keys allow only alphanumerics, '.', '-' and '_'. Scope saved
// credentials to the endpoint so switching servers never reuses another key.
const STORAGE_KEY = `appless.model-key.${Array.from(MODEL_BASE_URL, (c) => c.codePointAt(0)!.toString(16)).join("-")}`;
const ENV_KEY = process.env.EXPO_PUBLIC_THESYS_API_KEY ?? process.env.EXPO_PUBLIC_MODEL_API_KEY;

async function persistedRead(): Promise<string | null> {
  if (Platform.OS === "web") {
    try {
      return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(STORAGE_KEY);
}

async function persistedWrite(value: string | null) {
  if (Platform.OS === "web") {
    try {
      if (value === null) globalThis.localStorage?.removeItem(STORAGE_KEY);
      else globalThis.localStorage?.setItem(STORAGE_KEY, value);
    } catch {
      // storage unavailable (private mode) - key lives for the session only
    }
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(STORAGE_KEY);
  else await SecureStore.setItemAsync(STORAGE_KEY, value);
}

export type KeyStatus = "loading" | "missing" | "present" | "anonymous" | "rejected";

/**
 * Tiny external store (mirrors screenStore's shape) so the shell can gate on
 * key availability via useSyncExternalStore.
 */
class KeyStore {
  private key: string | null = ENV_KEY?.trim() || null;
  private status: KeyStatus = this.key ? "present" : "loading";
  private listeners = new Set<() => void>();
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.key
      ? Promise.resolve()
      : persistedRead()
          .then((stored) => {
            // A key entered while hydration was in flight wins.
            if (this.status !== "loading") return;
            this.key = stored?.trim() || null;
            this.setStatus(this.key ? "present" : MODEL_AUTH_REQUIRED ? "missing" : "anonymous");
          })
          .catch(() => {
            if (this.status === "loading") {
              this.setStatus(MODEL_AUTH_REQUIRED ? "missing" : "anonymous");
            }
          });
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getStatus = (): KeyStatus => this.status;

  get(): string | null {
    return this.key;
  }

  async set(key: string) {
    const value = key.trim();
    if (!value) return;
    this.key = value;
    this.setStatus("present");
    await persistedWrite(this.key).catch(() => {});
  }

  /**
   * The API rejected `rejectedKey` (401/403) - drop it and re-show the gate.
   * No-ops if the user already replaced the key (a stale in-flight stream
   * must not wipe a newly entered valid key).
   */
  markRejected(rejectedKey: string | null) {
    if (this.key !== rejectedKey) return;
    this.key = null;
    this.setStatus("rejected");
    persistedWrite(null).catch(() => {});
  }

  private setStatus(s: KeyStatus) {
    this.status = s;
    this.listeners.forEach((fn) => fn());
  }
}

export const modelKey = new KeyStore();
