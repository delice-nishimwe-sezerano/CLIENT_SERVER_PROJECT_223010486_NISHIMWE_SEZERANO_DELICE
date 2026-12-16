"use client";

import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { formatError } from "@/lib/errors";
import { useRequireAuth } from "@/lib/useAuth";
import Nav from "@/components/Nav";

type Room = {
  id: number;
  name: string;
  capacity: number;
  hourly_rate: number;
};
type PaymentSettings = { payment_instructions: string };

function subscribeToClock(onChange: () => void) {
  const interval = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(interval);
}

function getClockSnapshot() {
  return Math.floor(Date.now() / 60_000) * 60_000;
}

function addHour(local: string) {
  if (!local) return "";
  const d = new Date(local);
  d.setHours(d.getHours() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function Form() {
  const { ready, email, isAdmin } = useRequireAuth();
  const router = useRouter();
  const params = useSearchParams();
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, () => 0);
  const startParam = params.get("start") ?? "";

  const [rooms, setRooms] = useState<Room[]>([]);
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [room, setRoom] = useState(params.get("room") ?? "");
  const [start, setStart] = useState(startParam);
  const [end, setEnd] = useState(addHour(startParam));
  const [attendees, setAttendees] = useState("1");
  const [initialPaymentReference, setInitialPaymentReference] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!ready) return;
    Promise.all([
      api<{ results: Room[] }>("/rooms/?page_size=100"),
      api<PaymentSettings>("/settings/payment/"),
    ])
      .then(([roomPage, settings]) => {
        setRooms(roomPage.results);
        setPaymentInstructions(settings.payment_instructions);
      })
      .catch((e) => setError(formatError(e)));
  }, [ready]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const booking = await api<{ id: number }>("/bookings/", {
        method: "POST",
        body: JSON.stringify({
          room: Number(room),
          start_time: new Date(start).toISOString(),
          end_time: new Date(end).toISOString(),
          attendees: Number(attendees),
          ...(initialPaymentReference.trim()
            ? { initial_payment_reference: initialPaymentReference.trim() }
            : {}),
        }),
      });
      router.push(`/bookings/${booking.id}`);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSaving(false);
    }
  }

  if (!ready) return <p className="p-6">Checking your session...</p>;

  const selected = rooms.find((r) => String(r.id) === room);
  const startDate = start ? new Date(start) : null;
  const endDate = end ? new Date(end) : null;
  const durationHours =
    startDate && endDate
      ? (endDate.getTime() - startDate.getTime()) / 3_600_000
      : 0;
  const estimatedAmount =
    selected && selected.hourly_rate > 0 && durationHours > 0
      ? Math.round(selected.hourly_rate * durationHours)
      : null;
  const shortNotice =
    startDate !== null &&
    startDate.getTime() <= now + 3 * 24 * 60 * 60 * 1000;

  return (
    <main className="min-h-screen bg-[#f8f5f1] px-4 py-6 md:px-8 md:py-8">
      <div className="mx-auto max-w-2xl">
      <Nav email={email} isAdmin={isAdmin} />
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
              <option key={r.id} value={r.id}>
                {r.name} · {r.capacity} people · {new Intl.NumberFormat("en-RW").format(r.hourly_rate)} RWF/hour
              </option>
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

        {selected && (
          <div className="rounded-xl border border-[#e7ddd4] bg-[#fbf8f5] p-4 text-sm">
            <p className="font-semibold text-[#49362b]">
              Estimated total:{" "}
              <span className="text-[#6f4e3d]">
                {selected.hourly_rate < 1
                  ? "Price not configured; contact the administrator"
                  : estimatedAmount === null
                  ? "Enter a valid start and end time"
                  : `${new Intl.NumberFormat("en-RW").format(estimatedAmount)} RWF`}
              </span>
            </p>
            <p className="mt-1 text-[#806f67]">
              {shortNotice
                ? "Payment is due immediately for bookings within three days."
                : `Pay by ${
                    startDate
                      ? new Date(
                          startDate.getTime() - 3 * 24 * 60 * 60 * 1000
                        ).toLocaleString()
                      : "three days before your booking"
                  }.`}
            </p>
            {paymentInstructions && (
              <p className="mt-2 whitespace-pre-wrap text-[#806f67]">
                {paymentInstructions}
              </p>
            )}
          </div>
        )}

        {shortNotice && (
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-[#49362b]">
              Payment transaction reference
            </span>
            <input
              required
              maxLength={120}
              value={initialPaymentReference}
              onChange={(e) => setInitialPaymentReference(e.target.value)}
              placeholder="Pay first, then enter your transaction reference"
              className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
            />
            <span className="mt-1 block text-xs text-[#806f67]">
              For bookings within three days, submit proof of payment now.
              The administrator will verify it.
            </span>
          </label>
        )}

        {error && <p className="rounded bg-red-100 p-3 text-red-700">{error}</p>}

        <button disabled={saving || !selected || selected.hourly_rate < 1} className="w-full rounded-xl bg-[#6f4e3d] px-4 py-3 font-semibold text-white hover:bg-[#4a3023] disabled:opacity-50">
          {saving ? "Saving..." : "Reserve room"}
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