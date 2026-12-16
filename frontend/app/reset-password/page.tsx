"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { PASSWORD_RECOVERY_KEY } from "@/lib/session";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let recoveryReceived = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) {
        recoveryReceived = true;
        setRecoveryReady(true);
        setChecking(false);
        setError("");
      }
    });

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;

      if (sessionError) {
        setError(sessionError.message);
        setChecking(false);
        return;
      }

      const recoveryFlag =
        window.sessionStorage.getItem(PASSWORD_RECOVERY_KEY) === "true";
      const recoveryHash =
        new URLSearchParams(window.location.hash.slice(1)).get("type") ===
        "recovery";

      if (
        data.session
        && (recoveryReceived || recoveryFlag || recoveryHash)
      ) {
        setRecoveryReady(true);
        setChecking(false);
      } else {
        setError("This reset link is invalid or has expired. Request a new one.");
        setChecking(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Password must have at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });
      if (updateError) {
        setError(updateError.message);
        return;
      }

      const { error: signOutError } = await supabase.auth.signOut({
        scope: "local",
      });
      if (signOutError) {
        setError(
          "Password changed, but we could not end the recovery session. Please log out and sign in again."
        );
        return;
      }

      window.sessionStorage.removeItem(PASSWORD_RECOVERY_KEY);
      router.replace("/login?reset=success");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not update the password."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f8f5f1] px-4 py-8">
      <section className="w-full max-w-md rounded-2xl border border-[#e7ddd4] bg-white p-7 shadow-[0_12px_40px_rgba(74,45,32,0.08)] sm:p-9">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#9a6a48]">
          Account recovery
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#2d2019]">
          Set a new password
        </h1>

        {checking && (
          <p className="mt-4 text-sm text-[#806f67]">
            Checking your password reset link...
          </p>
        )}
        {error && (
          <p
            role={recoveryReady ? "alert" : "status"}
            className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
          >
            {error}
          </p>
        )}

        {!checking && recoveryReady && (
          <form onSubmit={updatePassword} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="new-password"
                className="mb-2 block text-sm font-semibold text-[#49362b]"
              >
                New password
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-xl border border-[#d8cbbb] px-4 py-3 text-[#2d2019] outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
              />
            </div>
            <div>
              <label
                htmlFor="confirm-password"
                className="mb-2 block text-sm font-semibold text-[#49362b]"
              >
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="w-full rounded-xl border border-[#d8cbbb] px-4 py-3 text-[#2d2019] outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-[#6f4e3d] px-4 py-3 font-semibold text-white hover:bg-[#4a3023] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Updating..." : "Update password"}
            </button>
          </form>
        )}

        {!checking && !recoveryReady && (
          <Link
            href="/forgot-password"
            className="mt-5 inline-block text-sm font-semibold text-[#6f4e3d] hover:text-[#4a3023] hover:underline"
          >
            Request a new reset link
          </Link>
        )}
      </section>
    </main>
  );
}
