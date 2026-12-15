"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatError } from "@/lib/errors";
import { useRequireAuth } from "@/lib/useAuth";
import Nav from "@/components/Nav";

type Booking = {
  id: number; room_name: string; start_time: string; end_time: string; attendees: number;
};
type Page = { count: number; next: string | null; previous: string | null; results: Booking[] };

export default function MyBookingsPage() {
  const { ready, email } = useRequireAuth();
  const [data, setData] = useState<Page | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  function load() {
    setLoading(true);
    setError("");
    api(`/bookings/?mine=1&page=${page}`)
      .then(setData)
      .catch((e) => setError(formatError(e)))
      .finally(() => setLoading(false));
  }

  useEffect(() => { if (ready) load(); }, [ready, page]);

  async function cancel(id: number) {
    if (!window.confirm("Cancel this booking?")) return;
    try {
      await api(`/bookings/${id}/`, { method: "DELETE" });
      load();
    } catch (e) {
      setError(formatError(e));
    }
  }

  if (!ready) return <p className="p-6">Checking your session...</p>;

  return (
    <main className="mx-auto max-w-3xl p-6">
      <Nav email={email} />
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">My bookings</h1>
        <Link href="/bookings/new" className="rounded bg-blue-600 px-3 py-2 text-white">New booking</Link>
      </div>

      {loading && <p>Loading bookings...</p>}
      {error && <p className="mb-3 rounded bg-red-100 p-3 text-red-700">{error}</p>}
      {!loading && !error && data?.results.length === 0 && (
        <p className="text-gray-600">You have no bookings yet.</p>
      )}

      <ul className="space-y-3">
        {data?.results.map((b) => (
          <li key={b.id} className="flex items-center justify-between rounded border p-4">
            <div>
              <Link href={`/bookings/${b.id}`} className="font-semibold text-blue-700 underline">
                {b.room_name}
              </Link>
              <p className="text-sm text-gray-600">
                {new Date(b.start_time).toLocaleString()} to {new Date(b.end_time).toLocaleTimeString()}
                {" "}· {b.attendees} people
              </p>
            </div>
            <button onClick={() => cancel(b.id)} className="rounded border px-3 py-1 text-red-700">
              Cancel
            </button>
          </li>
        ))}
      </ul>

      {data && data.count > 0 && (
        <div className="mt-6 flex items-center gap-3">
          <button disabled={!data.previous} onClick={() => setPage(page - 1)}
            className="rounded border px-3 py-1 disabled:opacity-40">Previous</button>
          <span className="text-sm">Page {page} ({data.count} bookings)</span>
          <button disabled={!data.next} onClick={() => setPage(page + 1)}
            className="rounded border px-3 py-1 disabled:opacity-40">Next</button>
        </div>
      )}
    </main>
  );
}