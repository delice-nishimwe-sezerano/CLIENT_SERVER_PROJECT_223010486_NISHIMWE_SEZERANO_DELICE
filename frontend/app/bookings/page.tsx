"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatError } from "@/lib/errors";
import { useRequireAuth } from "@/lib/useAuth";
import Nav from "@/components/Nav";

type Booking = {
  id: number;
  room_name: string;
  start_time: string;
  end_time: string;
  attendees: number;
  amount_due: number;
  payment_due_at: string | null;
  payment_status: "PENDING" | "REPORTED" | "PAID" | "REJECTED" | "NOT_REQUIRED";
  status: "CONFIRMED" | "CANCELLED";
};
type Page = { count: number; next: string | null; previous: string | null; results: Booking[] };

export default function MyBookingsPage() {
  const { ready, email, isAdmin } = useRequireAuth();
  const [data, setData] = useState<Page | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    () => api<Page>(`/bookings/?mine=1&page=${page}`),
    [page]
  );

  useEffect(() => {
    if (!ready) return;

    let active = true;
    void load()
      .then((result) => {
        if (!active) return;
        setData(result);
        setError("");
      })
      .catch((e) => {
        if (active) setError(formatError(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ready, load]);

  async function cancel(id: number) {
    if (!window.confirm("Cancel this booking?")) return;
    try {
      await api(`/bookings/${id}/`, { method: "DELETE" });
      setLoading(true);
      const result = await load();
      setData(result);
      setError("");
    } catch (e) {
      setError(formatError(e));
    } finally {
      setLoading(false);
    }
  }

  if (!ready) return <p className="p-6">Checking your session...</p>;

  return (
    <main className="min-h-screen bg-[#f8f5f1] px-4 py-6 md:px-8 md:py-8">
      <div className="mx-auto max-w-5xl">
        <Nav email={email} isAdmin={isAdmin} />
        <div className="mb-7 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#9a6a48]">Your schedule</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#2d2019]">My bookings</h1>
            <p className="mt-2 text-sm text-[#806f67]">Review and manage your upcoming meeting rooms.</p>
          </div>
          <Link href="/bookings/new" className="rounded-xl bg-[#6f4e3d] px-4 py-3 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(111,78,61,0.20)] hover:bg-[#4a3023]">
            + New booking
          </Link>
        </div>

        {loading && (
          <div className="rounded-2xl border border-[#e7ddd4] bg-white p-10 text-center text-sm text-[#806f67]">Loading bookings...</div>
        )}
        {error && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {!loading && !error && data?.results.length === 0 && (
          <div className="rounded-2xl border border-[#e7ddd4] bg-white px-6 py-16 text-center shadow-[0_10px_35px_rgba(74,45,32,0.06)]">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#f4ede7] text-xl text-[#6f4e3d]">✓</div>
            <h2 className="text-lg font-bold text-[#2d2019]">No bookings yet</h2>
            <p className="mt-2 text-sm text-[#806f67]">Create a booking to reserve a meeting room.</p>
          </div>
        )}

        {data && data.results.length > 0 && (
          <ul className="space-y-3">
            {data.results.map((b) => (
              <li key={b.id} className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e7ddd4] bg-white p-5 shadow-[0_8px_25px_rgba(74,45,32,0.05)] sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/bookings/${b.id}`} className="font-bold text-[#5c4032] hover:text-[#9a6a48]">
                      {b.room_name}
                    </Link>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      b.status === "CANCELLED"
                        ? "bg-gray-100 text-gray-600"
                        : "bg-[#f4ede7] text-[#6f4e3d]"
                    }`}>
                      {b.status === "CANCELLED" ? "Cancelled" : b.payment_status === "NOT_REQUIRED" ? "Legacy booking" : b.payment_status === "PAID" ? "Paid" : b.payment_status === "REPORTED" ? "Payment under review" : "Payment pending"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[#806f67]">
                    {new Date(b.start_time).toLocaleString()} to {new Date(b.end_time).toLocaleTimeString()}
                    {" "}· {b.attendees} people
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#49362b]">
                    {new Intl.NumberFormat("en-RW").format(b.amount_due)} RWF
                    {b.payment_due_at && b.payment_status === "PENDING" && b.status === "CONFIRMED" && (
                      <span className="font-normal text-[#806f67]">
                        {" "}· Pay by {new Date(b.payment_due_at).toLocaleString()}
                      </span>
                    )}
                  </p>
                </div>
                {b.status === "CONFIRMED" && (
                  <button onClick={() => cancel(b.id)} className="rounded-lg border border-[#dfccc2] px-3 py-2 text-sm font-semibold text-[#9a4f3d] hover:bg-[#fff5f1]">
                    Cancel
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {data && data.count > 0 && (
          <div className="mt-6 flex items-center justify-between gap-3">
            <button disabled={!data.previous} onClick={() => { setLoading(true); setPage(page - 1); }}
              className="rounded-lg border border-[#d8cbbb] bg-white px-4 py-2 text-sm font-semibold text-[#5c4032] disabled:opacity-40">Previous</button>
            <span className="text-sm text-[#806f67]">Page {page} · {data.count} bookings</span>
            <button disabled={!data.next} onClick={() => { setLoading(true); setPage(page + 1); }}
              className="rounded-lg border border-[#d8cbbb] bg-white px-4 py-2 text-sm font-semibold text-[#5c4032] disabled:opacity-40">Next</button>
          </div>
        )}
      </div>
    </main>
  );
}