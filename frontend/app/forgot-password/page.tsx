"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { PASSWORD_RECOVERY_KEY } from "@/lib/session";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function sendResetEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setSent(false);
    window.sessionStorage.removeItem(PASSWORD_RECOVERY_KEY);

    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: `${window.location.origin}/reset-password` }
      );

      if (resetError) {
        setError(resetError.message);
        return;
      }

      setSent(true);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not send the password reset email."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f8f5f1] px-4 py-8">
      <section className="w-full max-w-md rounded-2xl border border-[#e7ddd4] bg-white p-7 shadow-[0_12px_40px_rgba(74,45,32,0.08)] sm:p-9">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#9a6a48]">
          Account recovery
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#2d2019]">
          Forgot password?
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#806f67]">
          Enter your account email and we will send a secure password reset link.
        </p>

        {sent && (
          <p
            role="status"
            className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800"
          >
            If an account exists for that email, a password reset link is on its way.
            Check your inbox and spam folder.
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <form onSubmit={sendResetEmail} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="recovery-email"
              className="mb-2 block text-sm font-semibold text-[#49362b]"
            >
              Email address
            </label>
            <input
              id="recovery-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-xl border border-[#d8cbbb] px-4 py-3 text-[#2d2019] outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
              placeholder="you@example.com"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#6f4e3d] px-4 py-3 font-semibold text-white hover:bg-[#4a3023] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Sending..." : "Send reset link"}
          </button>
        </form>

        <Link
          href="/login"
          className="mt-6 inline-block text-sm font-semibold text-[#6f4e3d] hover:text-[#4a3023] hover:underline"
        >
          Back to login
        </Link>
      </section>
    </main>
  );
}
