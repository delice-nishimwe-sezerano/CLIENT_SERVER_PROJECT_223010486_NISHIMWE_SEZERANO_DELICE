import { createClient } from "@supabase/supabase-js";
import {
  LAST_ACTIVITY_KEY,
  PASSWORD_RECOVERY_KEY,
  SESSION_EXPIRED_KEY,
} from "./session";

const AUTH_STORAGE_PREFIX = "meeting-room-booking-auth-";
const TAB_ID_KEY = "meeting-room-booking-tab-id";

function getAuthOptions() {
  if (typeof window === "undefined") {
    return { storageKey: `${AUTH_STORAGE_PREFIX}server` };
  }

  const navigation = performance.getEntriesByType(
    "navigation"
  )[0] as PerformanceNavigationTiming | undefined;
  const openedInAnotherTab =
    Boolean(window.opener) && navigation?.type === "navigate";

  let tabId = window.sessionStorage.getItem(TAB_ID_KEY);

  if (openedInAnotherTab) {
    for (let index = window.sessionStorage.length - 1; index >= 0; index--) {
      const key = window.sessionStorage.key(index);
      if (key?.startsWith(AUTH_STORAGE_PREFIX)) {
        window.sessionStorage.removeItem(key);
      }
    }
    window.sessionStorage.removeItem(LAST_ACTIVITY_KEY);
    window.sessionStorage.removeItem(PASSWORD_RECOVERY_KEY);
    window.sessionStorage.removeItem(SESSION_EXPIRED_KEY);
    tabId = null;
  }

  if (!tabId) {
    tabId = crypto.randomUUID();
    window.sessionStorage.setItem(TAB_ID_KEY, tabId);
  }

  return {
    storage: window.sessionStorage,
    storageKey: `${AUTH_STORAGE_PREFIX}${tabId}`,
  };
}

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_KEY!,
  {
    auth: getAuthOptions(),
  }
);

supabase.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") {
    window.sessionStorage.setItem(PASSWORD_RECOVERY_KEY, "true");
  }
});