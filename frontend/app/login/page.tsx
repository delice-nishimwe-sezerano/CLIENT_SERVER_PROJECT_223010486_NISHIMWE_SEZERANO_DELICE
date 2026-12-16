
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();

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
  const [notice, setNotice] = useState("");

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
        setLoginError(error.message);
        return;
      }

      if (!data.session) {
        setLoginError("Login failed. Please try again.");
        return;
      }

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

      // Important: Do not leave the new user logged in.
      if (data.session) {
        const { error: signOutError } = await supabase.auth.signOut();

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
        data.session
          ? "Account created successfully! Please enter your password and log in."
          : "Account created successfully! Check your email to confirm your account, then log in."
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
    <main className="min-h-screen flex items-center justify-center bg-[#f8f5f1] px-4 py-10">

      {/* LOGIN CARD */}
      <div className="w-full max-w-md rounded-3xl border border-[#e7ddd4] bg-white p-8 shadow-[0_20px_60px_rgba(74,45,32,0.12)]">

        <div className="mb-8 text-center">

          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-[#6f4e3d] text-2xl font-bold text-white">
            MR
          </div>

          <h1 className="text-3xl font-bold text-slate-800">
            Welcome Back
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Meeting Room Booking System
          </p>

          <p className="mt-1 text-sm text-slate-500">
            Log in to manage your room bookings.
          </p>

        </div>

        {/* SUCCESS MESSAGE AFTER SIGNUP */}
        {notice && (
          <div className="mb-5 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
            <p className="font-semibold">
              ✓ Account Created Successfully!
            </p>
            <p className="mt-1">{notice}</p>
          </div>
        )}

        {/* LOGIN ERROR */}
        {loginError && (
          <div className="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {loginError}
          </div>
        )}

        {/* LOGIN FORM */}
        <form onSubmit={handleLogin} className="space-y-5">

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Email Address
            </label>

            <input
              type="email"
              required
              autoComplete="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none transition focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Password
            </label>

            <input
              type="password"
              required
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none transition focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
            />
          </div>

          <button
            type="submit"
            disabled={loginLoading}
            className="w-full rounded-xl bg-[#6f4e3d] p-3 font-semibold text-white transition hover:bg-[#4a3023] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loginLoading ? "Logging in..." : "Log In"}
          </button>

        </form>

        {/* SIGNUP LINK */}
        <div className="mt-7 border-t border-slate-200 pt-6 text-center">

          <p className="text-sm text-slate-600">
            Don't have an account?
          </p>

          <button
            type="button"
            onClick={openSignup}
            className="mt-2 font-semibold text-[#6f4e3d] hover:text-[#4a3023] hover:underline"
          >
            Create an Account
          </button>

        </div>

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
