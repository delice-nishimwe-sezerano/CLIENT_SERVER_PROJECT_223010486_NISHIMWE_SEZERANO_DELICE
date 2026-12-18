"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  LAST_ACTIVITY_KEY,
  SESSION_EXPIRED_KEY,
  SESSION_IDLE_TIMEOUT_MS,
} from "@/lib/session";

const ACTIVITY_EVENTS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "touchstart",
  "scroll",
  "wheel",
] as const;

export default function SessionGuard({ children }: { children: ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    let authenticated = false;
    let expired = false;
    let lastActivity = Date.now();
    let timeout: ReturnType<typeof setTimeout> | undefined;

    function clearIdleTimeout() {
      if (timeout) {
        clearTimeout(timeout);
        timeout = undefined;
      }
    }

    function scheduleIdleTimeout() {
      clearIdleTimeout();
      const remaining = SESSION_IDLE_TIMEOUT_MS - (Date.now() - lastActivity);
      timeout = setTimeout(() => {
        void expireSession();
      }, Math.max(remaining, 0));
    }

    async function expireSession() {
      if (!authenticated || expired) return;
      expired = true;
      authenticated = false;
      clearIdleTimeout();
      window.sessionStorage.setItem(SESSION_EXPIRED_KEY, "true");

      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) {
        console.error("Could not end the idle session:", error.message);
      }

      window.sessionStorage.removeItem(LAST_ACTIVITY_KEY);
      router.replace("/login?reason=idle");
    }

    function beginSession(resetActivity: boolean) {
      if (resetActivity) {
        expired = false;
        window.sessionStorage.removeItem(SESSION_EXPIRED_KEY);
      }
      if (expired) return;
      if (window.sessionStorage.getItem(SESSION_EXPIRED_KEY) === "true") {
        authenticated = false;
        clearIdleTimeout();
        return;
      }

      if (!authenticated) {
        authenticated = true;
        const savedActivity = Number(
          window.sessionStorage.getItem(LAST_ACTIVITY_KEY)
        );
        lastActivity =
          !resetActivity && Number.isFinite(savedActivity) && savedActivity > 0
            ? savedActivity
            : Date.now();
      } else if (resetActivity) {
        lastActivity = Date.now();
      }

      if (Date.now() - lastActivity >= SESSION_IDLE_TIMEOUT_MS) {
        void expireSession();
        return;
      }

      window.sessionStorage.setItem(LAST_ACTIVITY_KEY, String(lastActivity));
      scheduleIdleTimeout();
    }

    function recordActivity() {
      if (!authenticated || expired) return;
      if (Date.now() - lastActivity >= SESSION_IDLE_TIMEOUT_MS) {
        void expireSession();
        return;
      }

      lastActivity = Date.now();
      window.sessionStorage.setItem(LAST_ACTIVITY_KEY, String(lastActivity));
      scheduleIdleTimeout();
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        beginSession(event === "SIGNED_IN");
      } else {
        authenticated = false;
        clearIdleTimeout();
        window.sessionStorage.removeItem(LAST_ACTIVITY_KEY);
      }
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error("Could not check the current session:", error.message);
        return;
      }
      if (data.session) beginSession(false);
    });

    ACTIVITY_EVENTS.forEach((event) =>
      window.addEventListener(event, recordActivity, { passive: true })
    );

    return () => {
      clearIdleTimeout();
      subscription.unsubscribe();
      ACTIVITY_EVENTS.forEach((event) =>
        window.removeEventListener(event, recordActivity)
      );
    };
  }, [router]);

  return children;
}
