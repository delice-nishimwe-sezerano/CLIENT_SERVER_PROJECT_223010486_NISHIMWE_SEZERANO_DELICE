
"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { hasConfirmedEmail, isAdminEmail } from "@/lib/auth-constants";
import { supabase } from "@/lib/supabase";
import {
  SESSION_EXPIRED_KEY,
  SESSION_IDLE_TIMEOUT_MINUTES,
} from "@/lib/session";

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading sign-in...</p>}>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionExpired = searchParams.get("reason") === "idle";
  const sessionUnverified = searchParams.get("reason") === "session";
  const passwordReset = searchParams.get("reset") === "success";
  const emailConfirmed = searchParams.get("confirmed") === "success";

  // Login states
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  // Signup modal states
  const [showSignup, setShowSignup] = useState(false);
  const [fullName, setFullName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [signupError, setSignupError] = useState("");
  const [signupLoading, setSignupLoading] = useState(false);

  // Message after successful registration
  const [notice, setNotice] = useState(
    emailConfirmed
      ? "Email confirmed successfully. Please log in with your password."
      : ""
  );

  useEffect(() => {
    if (!emailConfirmed) return;

    supabase.auth.signOut({ scope: "local" }).catch(() => {
      // The login page remains usable even if a stale local session cannot be cleared.
    });

    window.history.replaceState(
      null,
      "",
      "/login"
    );
  }, [emailConfirmed]);

  // =========================
  // LOGIN FUNCTION
  // =========================
  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setLoginError("");
    setNotice("");
    setLoginLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setLoginError(
          error.code === "email_not_confirmed"
            ? "Please verify your email address before signing in."
            : error.message
        );
        return;
      }

      if (!data.session) {
        setLoginError("Login failed. Please try again.");
        return;
      }

      if (
        !isAdminEmail(data.user.email)
        && !hasConfirmedEmail(data.user)
      ) {
        const { error: signOutError } = await supabase.auth.signOut({
          scope: "local",
        });
        setLoginError(
          signOutError
            ? "Please verify your email before signing in. We could not end this session automatically; contact the administrator."
            : "Please verify your email address before signing in."
        );
        return;
      }

      window.sessionStorage.removeItem(SESSION_EXPIRED_KEY);

      // Login successful: go to rooms
      router.replace("/rooms");
      router.refresh();

    } catch {
      setLoginError("Something went wrong. Please try again.");
    } finally {
      setLoginLoading(false);
    }
  }

  // =========================
  // SIGNUP FUNCTION
  // =========================
  async function handleSignup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setSignupError("");

    if (signupPassword.length < 8) {
      setSignupError("Password must have at least 8 characters.");
      return;
    }

    if (signupPassword !== confirmPassword) {
      setSignupError("Passwords do not match.");
      return;
    }

    setSignupLoading(true);

    try {
      const cleanEmail = signupEmail.trim();

      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: signupPassword,

        options: {
          data: {
            full_name: fullName.trim(),
          },
          emailRedirectTo: `${window.location.origin}/login?confirmed=success`,
        },
      });

      if (error) {
        setSignupError(error.message);
        return;
      }

      if (!data.user) {
        setSignupError("Account could not be created. Please try again.");
        return;
      }

      const needsEmailConfirmation =
        !isAdminEmail(cleanEmail) && !hasConfirmedEmail(data.user);

      // Important: Do not leave the new user logged in.
      if (data.session) {
        const { error: signOutError } = await supabase.auth.signOut({
          scope: "local",
        });

        if (signOutError) {
          setSignupError(
            "Account created, but automatic sign out failed. Please sign out before logging in."
          );
          return;
        }
      }

      // Return to LOGIN page after signup
      setEmail(cleanEmail);
      setPassword("");

      setShowSignup(false);

      setNotice(
        needsEmailConfirmation || !data.session
          ? "Account created. Check your email and confirm the address before logging in."
          : "Account created successfully! Please enter your password and log in."
      );

      // Clear signup fields
      setFullName("");
      setSignupEmail("");
      setSignupPassword("");
      setConfirmPassword("");

    } catch {
      setSignupError("Something went wrong. Please try again.");
    } finally {
      setSignupLoading(false);
    }
  }

  // =========================
  // OPEN AND CLOSE MODAL
  // =========================
  function openSignup() {
    setSignupError("");
    setNotice("");
    if (sessionExpired) router.replace("/login");
    setShowSignup(true);
  }

  function closeSignup() {
    setShowSignup(false);
    setSignupError("");
    setFullName("");
    setSignupEmail("");
    setSignupPassword("");
    setConfirmPassword("");
  }

  // =========================
  // USER INTERFACE
  // =========================
  return (
    <main className="min-h-screen bg-[#f3eee8] px-3 py-4 sm:px-6 sm:py-6 lg:grid lg:place-items-center">
      <div className="mx-auto grid w-full max-w-6xl overflow-hidden rounded-[2rem] border border-[#e7ddd4] bg-white shadow-[0_24px_80px_rgba(74,45,32,0.16)] lg:min-h-[680px] lg:grid-cols-[1.05fr_.95fr]">
        <section className="relative isolate min-h-[300px] overflow-hidden bg-[#2d2019] sm:min-h-[360px] lg:min-h-full">
          <Image
            src="/meeting-room.jpg"
            alt="Bright modern meeting room with a large conference table and comfortable chairs"
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 55vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#211610]/90 via-[#211610]/25 to-[#211610]/15" />
          <div className="relative flex min-h-[300px] flex-col justify-between p-6 text-white sm:min-h-[360px] sm:p-9 lg:min-h-[680px] lg:p-12">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-sm font-bold ring-1 ring-white/25 backdrop-blur">MR</span>
              <span className="text-sm font-semibold tracking-wide text-white/95">Meeting Room Booking</span>
            </div>
            <div className="max-w-lg pb-2">
              <span className="mb-4 inline-flex rounded-full border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-semibold tracking-wide text-white backdrop-blur">
                SPACE FOR GREAT IDEAS
              </span>
              <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
                Make room for better meetings.
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-white/80 sm:text-base">
                Find the right space, bring your team together, and make every
                conversation count.
              </p>
            </div>
          </div>
        </section>

        <section className="flex items-center justify-center px-6 py-10 sm:px-10 lg:px-14">
          <div className="w-full max-w-md">
            <div className="mb-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#9a6a48]">Welcome back</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#2d2019]">Sign in to your account</h2>
              <p className="mt-2 text-sm leading-6 text-[#806f67]">
                Log in to manage your room bookings and upcoming meetings.
              </p>
            </div>

            {notice && (
              <div role="status" className="mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                <p className="font-semibold">
                  Account created successfully
                </p>
                <p className="mt-1">{notice}</p>
              </div>
            )}

            {sessionExpired && (
              <div role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">Session expired</p>
                <p className="mt-1">
                  You were signed out after {SESSION_IDLE_TIMEOUT_MINUTES} minutes
                  of inactivity. Please log in again.
                </p>
              </div>
            )}
            {sessionUnverified && (
              <div role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">Please sign in again</p>
                <p className="mt-1">
                  Your session could not be verified. Please log in again.
                </p>
              </div>
            )}

            {passwordReset && (
              <div role="status" className="mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                Your password has been reset. Please sign in with your new password.
              </div>
            )}

            {loginError && (
              <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {loginError}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-[#49362b]">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#d8cbbb] bg-white px-4 py-3.5 text-[#2d2019] placeholder:text-[#aa9c91] outline-none transition focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label htmlFor="login-password" className="block text-sm font-semibold text-[#49362b]">
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-sm font-semibold text-[#6f4e3d] hover:text-[#4a3023] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#d8cbbb] bg-white px-4 py-3.5 text-[#2d2019] placeholder:text-[#aa9c91] outline-none transition focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                />
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full rounded-xl bg-[#6f4e3d] px-4 py-3.5 font-semibold text-white shadow-[0_8px_20px_rgba(111,78,61,0.18)] transition hover:-translate-y-0.5 hover:bg-[#4a3023] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loginLoading ? "Logging in..." : "Log in"}
              </button>
            </form>

            <div className="mt-8 border-t border-[#eee6df] pt-6 text-center">
              <p className="text-sm text-[#806f67]">New to Meeting Room Booking?</p>
              <button
                type="button"
                onClick={openSignup}
                className="mt-2 font-semibold text-[#6f4e3d] hover:text-[#4a3023] hover:underline"
              >
                Create an account
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* =========================
          SIGNUP MODAL
      ========================= */}
      {showSignup && (

        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4"
          onClick={closeSignup}
        >

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="signup-title"
            className="relative my-auto w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >

            {/* CLOSE BUTTON */}
            <button
              type="button"
              onClick={closeSignup}
              aria-label="Close signup"
              className="absolute right-5 top-4 text-2xl text-slate-400 hover:text-slate-800"
            >
              &times;
            </button>

            {/* MODAL HEADER */}
            <div className="mb-6">

              <h2
                id="signup-title"
                className="text-2xl font-bold text-slate-800"
              >
                Create Account
              </h2>

              <p className="mt-2 text-sm text-slate-500">
                Register as a staff member to book meeting rooms.
              </p>

            </div>

            {/* SIGNUP ERROR */}
            {signupError && (
              <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {signupError}
              </div>
            )}

            {/* SIGNUP FORM */}
            <form onSubmit={handleSignup} className="space-y-4">

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">
                  Full Name
                </label>

                <input
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">
                  Email Address
                </label>

                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Enter your email"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">
                  Password
                </label>

                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">
                  Confirm Password
                </label>

                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  placeholder="Confirm your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                />
              </div>

              <button
                type="submit"
                disabled={signupLoading}
                className="w-full rounded-xl bg-[#6f4e3d] p-3 font-semibold text-white transition hover:bg-[#4a3023] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {signupLoading ? "Creating Account..." : "Create Account"}
              </button>

            </form>

            {/* BACK TO LOGIN */}
            <div className="mt-6 border-t border-slate-200 pt-5 text-center">

              <p className="text-sm text-slate-600">
                Already have an account?
              </p>

              <button
                type="button"
                onClick={closeSignup}
                className="mt-2 font-semibold text-[#6f4e3d] hover:underline"
              >
                Back to Login
              </button>

            </div>

          </div>
        </div>
      )}

    </main>
  );
}
