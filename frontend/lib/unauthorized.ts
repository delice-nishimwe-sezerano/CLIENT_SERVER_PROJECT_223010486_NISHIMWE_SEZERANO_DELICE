import { supabase } from "./supabase";
import { SESSION_EXPIRED_KEY } from "./session";

export async function redirectToLoginAfterUnauthorized() {
  if (typeof window === "undefined") return;

  window.sessionStorage.setItem(SESSION_EXPIRED_KEY, "true");

  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      console.error("Could not end the expired session:", error.message);
    }
  } catch (error) {
    console.error("Could not end the expired session:", error);
  } finally {
    window.location.replace("/login?reason=idle");
  }
}
