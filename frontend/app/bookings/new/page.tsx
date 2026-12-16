"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { formatError } from "@/lib/errors";
import { useRequireAuth } from "@/lib/useAuth";
import Nav from "@/components/Nav";

type Room = { id: number; name: string; capacity: number };

function addHour(local: string) {
  if (!local) return "";
  const d = new Date(local);
  d.setHours(d.getHours() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function Form() {
  const { ready, email } = useRequireAuth();
  const router = useRouter();
  const params = useSearchParams();
  const startParam = params.get("start") ?? "";

  const [rooms, setRooms] = useState<Room[]>([]);
  const [room, setRoom] = useState(params.get("room") ?? "");
  const [start, setStart] = useState(startParam);
  const [end, setEnd] = useState(addHour(startParam));
  const [attendees, setAttendees] = useState("1");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!ready) return;
    api("/rooms/?page_size=100")
      .then((d) => setRooms(d.results))
      .catch((e) => setError(formatError(e)));
  }, [ready]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      await api("/bookings/", {
        method: "POST",
        body: JSON.stringify({
          room: Number(room),
          start_time: new Date(start).toISOString(),
          end_time: new Date(end).toISOString(),
          attendees: Number(attendees),
        }),
      });
      router.push("/bookings");
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSaving(false);
    }
  }

  if (!ready) return <p className="p-6">Checking your session...</p>;

  const selected = rooms.find((r) => String(r.id) === room);

  return (
    <main className="min-h-screen bg-[#f8f5f1] px-4 py-6 md:px-8 md:py-8">
      <div className="mx-auto max-w-2xl">
      <Nav email={email} />
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#9a6a48]">Reservation</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#2d2019]">New booking</h1>
      </div>
      <form onSubmit={submit} className="space-y-5 rounded-2xl border border-[#e7ddd4] bg-white p-6 shadow-[0_10px_35px_rgba(74,45,32,0.06)]">
        <label className="block">
          <span className="text-sm">Room</span>
          <select required value={room} onChange={(e) => setRoom(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#d8cbbb] bg-white p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10">
            <option value="">Choose a room</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>{r.name} (up to {r.capacity})</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm">Start</span>
          <input type="datetime-local" required value={start}
            onChange={(e) => { setStart(e.target.value); setEnd(addHour(e.target.value)); }}
            className="mt-1 w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10" />
        </label>
        <label className="block">
          <span className="text-sm">End</span>
          <input type="datetime-local" required value={end}
            onChange={(e) => setEnd(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10" />
        </label>
        <label className="block">
          <span className="text-sm">Attendees {selected ? `(max ${selected.capacity})` : ""}</span>
          <input type="number" min={1} required value={attendees}
            onChange={(e) => setAttendees(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10" />
        </label>

        {error && <p className="rounded bg-red-100 p-3 text-red-700">{error}</p>}

        <button disabled={saving} className="w-full rounded-xl bg-[#6f4e3d] px-4 py-3 font-semibold text-white hover:bg-[#4a3023] disabled:opacity-50">
          {saving ? "Saving..." : "Book room"}
        </button>
      </form>
      </div>
    </main>
  );
}

export default function NewBookingPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading...</p>}>
      <Form />
    </Suspense>
  );
}