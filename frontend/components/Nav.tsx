"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function Nav({ email }: { email: string }) {
  const router = useRouter();

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  return (
    <nav className="mb-6 flex items-center gap-4 border-b pb-3">
      <Link href="/rooms" className="font-semibold text-blue-700">Rooms</Link>
      <Link href="/bookings" className="font-semibold text-blue-700">My bookings</Link>
      <Link href="/calendar" className="font-semibold text-blue-700">Calendar</Link>
      <span className="ml-auto text-sm text-gray-600">{email}</span>
      <button onClick={logout} className="rounded border px-3 py-1 text-sm">Log out</button>
    </nav>
  );
}