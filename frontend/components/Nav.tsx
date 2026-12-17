"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function Nav({
  email,
  isAdmin = false,
}: {
  email: string;
  isAdmin?: boolean;
}) {
  const router = useRouter();

  async function logout() {
    await supabase.auth.signOut({ scope: "local" });
    router.replace("/login");
  }

  return (
    <nav className="mb-7 flex flex-wrap items-center gap-2 rounded-2xl border border-[#e7ddd4] bg-white px-4 py-3 shadow-[0_8px_30px_rgba(74,45,32,0.07)]">
      <Link href="/rooms" className="rounded-lg px-3 py-2 text-sm font-semibold text-[#6f4e3d] hover:bg-[#f4ede7] hover:text-[#4a3023]">Rooms</Link>
      <Link href="/gallery" className="rounded-lg px-3 py-2 text-sm font-semibold text-[#6f4e3d] hover:bg-[#f4ede7] hover:text-[#4a3023]">Gallery</Link>
      <Link href="/bookings" className="rounded-lg px-3 py-2 text-sm font-semibold text-[#6f4e3d] hover:bg-[#f4ede7] hover:text-[#4a3023]">My bookings</Link>
      <Link href="/calendar" className="rounded-lg px-3 py-2 text-sm font-semibold text-[#6f4e3d] hover:bg-[#f4ede7] hover:text-[#4a3023]">Calendar</Link>
      {isAdmin && <Link href="/staff" className="rounded-lg px-3 py-2 text-sm font-semibold text-[#6f4e3d] hover:bg-[#f4ede7] hover:text-[#4a3023]">Admin</Link>}
      <span className="ml-auto hidden text-sm text-[#806f67] sm:block">{email}</span>
      <button onClick={logout} className="rounded-lg border border-[#d8cbbb] px-3 py-2 text-sm font-semibold text-[#5c4032] hover:border-[#a4744f] hover:bg-[#f4ede7]">Log out</button>
    </nav>
  );
}