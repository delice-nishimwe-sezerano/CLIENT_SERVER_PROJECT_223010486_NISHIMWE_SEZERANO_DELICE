import { supabase } from "./supabase";
import { LAST_ACTIVITY_KEY } from "./session";

export async function redirectToLoginAfterUnauthorized() {
  if (typeof window === "undefined") return;

  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      console.error("Could not end the expired session:", error.message);
    }
  } catch (error) {
    console.error("Could not end the expired session:", error);
  } finally {
    window.sessionStorage.removeItem(LAST_ACTIVITY_KEY);
    window.location.replace("/login?reason=session");
  }
}
