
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
  user_email: string;
  amount_due: number;
  payment_due_at: string | null;
  payment_status: "PENDING" | "REPORTED" | "PAID" | "REJECTED" | "NOT_REQUIRED";
  payment_reference: string;
  paid_at: string | null;
  status: "CONFIRMED" | "CANCELLED";
};
type PaymentSettings = { payment_instructions: string };

export default function BookingDetailPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading booking details...</p>}>
      <BookingDetailContent />
    </Suspense>
  );
}

function BookingDetailContent() {
  const { ready, email, userId, isAdmin } = useRequireAuth();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);

  useEffect(() => {
    if (!ready) return;

    Promise.all([
      api<Booking>(`/bookings/${id}/`),
      api<PaymentSettings>("/settings/payment/"),
    ])
      .then(([bookingData, settingsData]) => {
        setBooking(bookingData);
        setPaymentInstructions(settingsData.payment_instructions);
      })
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

  async function reportPayment() {
    setError("");
    setSavingPayment(true);
    try {
      const updated = await api<Booking>(`/bookings/${id}/payment-report/`, {
        method: "POST",
        body: JSON.stringify({ payment_reference: paymentReference.trim() }),
      });
      setBooking(updated);
      setPaymentReference("");
    } catch (e) {
      setError(formatError(e));
    } finally {
      setSavingPayment(false);
    }
  }

  async function reviewPayment(action: "approve" | "reject") {
    setError("");
    try {
      const updated = await api<Booking>(`/bookings/${id}/payment-review/`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      setBooking(updated);
    } catch (e) {
      setError(formatError(e));
    }
  }

  if (!ready) {
    return <p className="p-6">Checking your session...</p>;
  }

  return (
    <main className="min-h-screen bg-[#f8f5f1] px-4 py-6 md:px-8 md:py-8">
      <div className="mx-auto max-w-3xl">
        <Nav email={email} isAdmin={isAdmin} />

        <Link href="/bookings" className="text-sm font-semibold text-[#6f4e3d] hover:underline">
          ← Back to my bookings
        </Link>

        <h1 className="mb-5 mt-3 text-3xl font-bold tracking-tight text-[#2d2019]">
          Booking details
        </h1>

        {loading && <p className="rounded-2xl border border-[#e7ddd4] bg-white p-8 text-[#806f67]">Loading booking...</p>}

        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>
        )}

        {booking && (
          <section className="space-y-5 rounded-2xl border border-[#e7ddd4] bg-white p-6 shadow-[0_10px_35px_rgba(74,45,32,0.06)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#9a6a48]">Reservation #{booking.id}</p>
                <h2 className="mt-1 text-xl font-bold text-[#2d2019]">{booking.room_name}</h2>
              </div>
              <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                booking.status === "CANCELLED"
                  ? "bg-gray-100 text-gray-600"
                  : booking.payment_status === "PAID"
                    ? "bg-green-100 text-green-800"
                    : booking.payment_status === "REPORTED"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-[#f4ede7] text-[#6f4e3d]"
              }`}>
                {booking.status === "CANCELLED"
                  ? "Cancelled"
                  : booking.payment_status === "PAID"
                    ? "Paid"
                    : booking.payment_status === "REPORTED"
                      ? "Payment under review"
                        : booking.payment_status === "NOT_REQUIRED"
                          ? "Legacy booking"
                      : "Payment pending"}
              </span>
            </div>

            {booking.status === "CONFIRMED" && (
              <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800">
                Your room is reserved. The amount due is{" "}
                {new Intl.NumberFormat("en-RW").format(booking.amount_due)} RWF.
              </p>
            )}

            <div className="grid gap-3 border-y border-[#eee6df] py-4 text-sm sm:grid-cols-2">
              <p><b className="text-[#49362b]">Start:</b> <span className="text-[#806f67]">{new Date(booking.start_time).toLocaleString()}</span></p>
              <p><b className="text-[#49362b]">End:</b> <span className="text-[#806f67]">{new Date(booking.end_time).toLocaleString()}</span></p>
              <p><b className="text-[#49362b]">Attendees:</b> <span className="text-[#806f67]">{booking.attendees}</span></p>
              <p><b className="text-[#49362b]">Total due:</b> <span className="font-semibold text-[#6f4e3d]">{new Intl.NumberFormat("en-RW").format(booking.amount_due)} RWF</span></p>
              {booking.payment_due_at && (
                <p className="sm:col-span-2">
                  <b className="text-[#49362b]">Payment deadline:</b>{" "}
                  <span className="text-[#806f67]">{new Date(booking.payment_due_at).toLocaleString()}</span>
                </p>
              )}
              {isAdmin && <p className="sm:col-span-2"><b className="text-[#49362b]">Booked by:</b> <span className="text-[#806f67]">{booking.user_email || booking.user_id}</span></p>}
            </div>

            {booking.status === "CONFIRMED" && ["PENDING", "REPORTED"].includes(booking.payment_status) && (
              <div className="rounded-xl border border-[#e7ddd4] bg-[#fbf8f5] p-4">
                <h3 className="font-semibold text-[#49362b]">Payment instructions</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#806f67]">{paymentInstructions}</p>
                {booking.payment_status === "PENDING" && booking.user_id === userId && (
                  <form
                    className="mt-4 space-y-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void reportPayment();
                    }}
                  >
                    <label className="block text-sm font-semibold text-[#49362b]" htmlFor="payment-reference">
                      Transaction reference
                    </label>
                    <input
                      id="payment-reference"
                      required
                      maxLength={120}
                      value={paymentReference}
                      onChange={(event) => setPaymentReference(event.target.value)}
                      placeholder="Enter the reference from your payment receipt"
                      className="w-full rounded-xl border border-[#d8cbbb] bg-white p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                    />
                    <button disabled={savingPayment} className="rounded-xl bg-[#6f4e3d] px-4 py-3 text-sm font-semibold text-white hover:bg-[#4a3023] disabled:opacity-50">
                      {savingPayment ? "Submitting..." : "I have paid"}
                    </button>
                  </form>
                )}
              </div>
            )}

            {booking.payment_status === "REPORTED" && booking.payment_reference && (
              <p className="text-sm text-[#806f67]">
                Payment reference: <b className="text-[#49362b]">{booking.payment_reference}</b>
              </p>
            )}

            {isAdmin && booking.payment_status === "REPORTED" && booking.status === "CONFIRMED" && (
              <div className="flex flex-wrap gap-3">
                <button onClick={() => reviewPayment("approve")} className="rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800">
                  Confirm payment
                </button>
                <button onClick={() => reviewPayment("reject")} className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50">
                  Reject and cancel
                </button>
              </div>
            )}

            {booking.status === "CANCELLED" && (
              <p className="rounded-xl bg-gray-100 p-4 text-sm text-gray-700">
                This booking was cancelled because payment was not confirmed by its deadline or the payment report was rejected.
              </p>
            )}

            {booking.user_id === userId && booking.status === "CONFIRMED" && (
              <button onClick={cancel} className="rounded-xl border border-[#dfccc2] px-4 py-2.5 text-sm font-semibold text-[#9a4f3d] hover:bg-[#fff5f1]">
                Cancel booking
              </button>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
