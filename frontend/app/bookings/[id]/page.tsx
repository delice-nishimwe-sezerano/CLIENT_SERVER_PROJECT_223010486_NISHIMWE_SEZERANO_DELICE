
"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { formatError } from "@/lib/errors";
import { useRequireAuth } from "@/lib/useAuth";
import Nav from "@/components/Nav";

type Booking = {
  id: number;
  room: number;
  room_name: string;
  user_id: string;
  start_time: string;
  end_time: string;
  attendees: number;
};

export default function BookingDetailPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading booking details...</p>}>
      <BookingDetailContent />
    </Suspense>
  );
}

function BookingDetailContent() {
  const { ready, email, userId } = useRequireAuth();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ready) return;

    api(`/bookings/${id}/`)
      .then(setBooking)
      .catch((e) => setError(formatError(e)))
      .finally(() => setLoading(false));
  }, [ready, id]);

  async function cancel() {
    if (!window.confirm("Cancel this booking?")) return;

    try {
      await api(`/bookings/${id}/`, { method: "DELETE" });
      router.push("/bookings");
    } catch (e) {
      setError(formatError(e));
    }
  }

  if (!ready) {
    return <p className="p-6">Checking your session...</p>;
  }

  return (
    <main className="mx-auto max-w-xl p-6">
      <Nav email={email} />

      <Link href="/bookings" className="text-sm text-blue-700 underline">
        Back to my bookings
      </Link>

      <h1 className="my-4 text-2xl font-bold">Booking details</h1>

      {loading && <p>Loading booking...</p>}

      {error && (
        <p className="rounded bg-red-100 p-3 text-red-700">{error}</p>
      )}

      {booking && (
        <div className="space-y-2 rounded border p-4">
          <p><b>Room:</b> {booking.room_name}</p>
          <p><b>Start:</b> {new Date(booking.start_time).toLocaleString()}</p>
          <p><b>End:</b> {new Date(booking.end_time).toLocaleString()}</p>
          <p><b>Attendees:</b> {booking.attendees}</p>

          {booking.user_id === userId ? (
            <button
              onClick={cancel}
              className="mt-3 rounded border px-3 py-1 text-red-700"
            >
              Cancel booking
            </button>
          ) : (
            <p className="text-sm text-gray-600">
              Booked by another staff member.
            </p>
          )}
        </div>
      )}
    </main>
  );
}
