"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { formatError } from "@/lib/errors";
import { useRequireAuth } from "@/lib/useAuth";
import Nav from "@/components/Nav";

type Room = { id: number; name: string; capacity: number };
type Booking = { id: number; room: number; start_time: string; end_time: string; attendees: number };

const HOURS = Array.from({ length: 10 }, (_, i) => 8 + i); // 08:00 to 17:00

export default function CalendarPage() {
  const { ready, email } = useRequireAuth();
  const router = useRouter();
  const [date, setDate] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Set today's date after the page loads (avoids the Next.js "new Date()" warning)
  useEffect(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    setDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  }, []);

  useEffect(() => {
    if (!ready || !date) return;
    setLoading(true);
    setError("");
    Promise.all([
      api("/rooms/?page_size=100"),
      api(`/bookings/?date=${date}&page_size=100`),
    ])
      .then(([r, b]) => { setRooms(r.results); setBookings(b.results); })
      .catch((e) => setError(formatError(e)))
      .finally(() => setLoading(false));
  }, [ready, date]);

  function slotBooking(roomId: number, hour: number) {
    const s = new Date(`${date}T${String(hour).padStart(2, "0")}:00`);
    const e = new Date(s.getTime() + 3600_000);
    return bookings.find(
      (b) => b.room === roomId && new Date(b.start_time) < e && new Date(b.end_time) > s
    );
  }

  function book(roomId: number, hour: number) {
    const start = `${date}T${String(hour).padStart(2, "0")}:00`;
    router.push(`/bookings/new?room=${roomId}&start=${start}`);
  }

  if (!ready) return <p className="p-6">Checking your session...</p>;

  return (
    <main className="mx-auto max-w-5xl p-6">
      <Nav email={email} />
      <div className="mb-4 flex items-center gap-4">
        <h1 className="text-2xl font-bold">Day view</h1>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
          className="rounded border p-2" />
      </div>

      {loading && <p>Loading calendar...</p>}
      {error && <p className="rounded bg-red-100 p-3 text-red-700">{error}</p>}
      {!loading && !error && rooms.length === 0 && <p className="text-gray-600">No rooms yet.</p>}

      {!loading && !error && rooms.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="border p-2 text-left">Time</th>
                {rooms.map((r) => <th key={r.id} className="border p-2">{r.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {HOURS.map((h) => (
                <tr key={h}>
                  <td className="border p-2">{String(h).padStart(2, "0")}:00</td>
                  {rooms.map((r) => {
                    const b = slotBooking(r.id, h);
                    return b ? (
                      <td key={r.id} className="border bg-red-100 p-2 text-center text-red-700">
                        Booked ({b.attendees})
                      </td>
                    ) : (
                      <td key={r.id} onClick={() => book(r.id, h)}
                        className="cursor-pointer border p-2 text-center text-green-700 hover:bg-green-100">
                        Free, click to book
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}