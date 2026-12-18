
"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { SESSION_EXPIRED_KEY } from "@/lib/session";
import { redirectToLoginAfterUnauthorized } from "@/lib/unauthorized";
import { fetchWithSessionRefresh } from "@/lib/api";

// Django API
const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"
).replace(/\/api\/?$/, "").replace(/\/$/, "");

// TYPES
type Room = {
  id: number | string;
  name: string;
  capacity: number;
  hourly_rate: number;
  image_url: string;
};

type Booking = {
  id: number | string;
  room_id?: number | string;
  room?: number | string | { id: number | string; name?: string };
  room_name?: string;
  user_id?: string;
  user_email?: string;
  start_time: string;
  end_time: string;
  attendees: number;
  amount_due: number;
  payment_due_at: string | null;
  payment_status: "PENDING" | "REPORTED" | "PAID" | "REJECTED" | "NOT_REQUIRED";
  payment_reference: string;
  status: "CONFIRMED" | "CANCELLED";
};
type PaymentSettings = { payment_instructions: string };
type UserProfile = { is_admin: boolean };

function subscribeToClock(onChange: () => void) {
  const interval = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(interval);
}

function getClockSnapshot() {
  return Math.floor(Date.now() / 60_000) * 60_000;
}

type ApiOptions = {
  method?: string;
  body?: unknown;
};

// FORMAT API ERRORS
function getApiError(data: unknown, status: number): string {
  if (typeof data === "string" && data) return data;

  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;

    if (typeof record.detail === "string") {
      return record.detail;
    }

    const messages = Object.entries(record).flatMap(([key, value]) => {
      if (Array.isArray(value)) {
        return value.map((item) => `${key}: ${String(item)}`);
      }

      if (typeof value === "string") {
        return [`${key}: ${value}`];
      }

      return [];
    });

    if (messages.length) return messages.join(" ");
  }

  return `Request failed. Status: ${status}`;
}

// API REQUEST WITH SUPABASE TOKEN
async function apiRequest<T>(
  token: string,
  endpoint: string,
  options: ApiOptions = {}
): Promise<T> {
  const hasBody = options.body !== undefined;

  const response = await fetchWithSessionRefresh(`${API_URL}${endpoint}`, {
    method: options.method || "GET",
    headers: {
      Accept: "application/json",
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
    cache: "no-store",
  }, token);

  const text = await response.text();

  let data: unknown = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    if (response.status === 401) {
      await redirectToLoginAfterUnauthorized();
    }

    throw new Error(getApiError(data, response.status));
  }

  return data as T;
}

async function apiRequestAll<T>(
  token: string,
  endpoint: string
): Promise<T[]> {
  const items: T[] = [];
  let nextEndpoint: string | null = endpoint;

  while (nextEndpoint) {
    const pageData: { next: string | null; results: T[] } =
      await apiRequest<{
      next: string | null;
      results: T[];
    }>(token, nextEndpoint);
    items.push(...pageData.results);
    nextEndpoint = pageData.next
      ? `${new URL(pageData.next).pathname}${new URL(pageData.next).search}`
      : null;
  }

  return items;
}

// BOOKING HELPERS
function getBookingRoomId(booking: Booking) {
  if (typeof booking.room === "object" && booking.room !== null) {
    return booking.room.id;
  }

  return booking.room_id ?? booking.room;
}

function toDateTimeInput(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const pad = (number: number) => String(number).padStart(2, "0");

  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

export default function StaffPage() {
  const router = useRouter();
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, () => 0);

  // AUTHENTICATION
  const [token, setToken] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [authLoading, setAuthLoading] = useState(true);
  const [adminVerified, setAdminVerified] = useState(false);

  // DATA
  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);

  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [notice, setNotice] = useState("");

  // NAVIGATION
  const [activeTab, setActiveTab] = useState<"rooms" | "bookings">("rooms");

  // ROOM FORM
  const [showRoomForm, setShowRoomForm] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [roomName, setRoomName] = useState("");
  const [roomCapacity, setRoomCapacity] = useState("10");
  const [roomHourlyRate, setRoomHourlyRate] = useState("");
  const [roomImageUrl, setRoomImageUrl] = useState("");
  const [roomSaving, setRoomSaving] = useState(false);
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [settingsSaving, setSettingsSaving] = useState(false);

  // BOOKING FORM
  const [showBookingForm, setShowBookingForm] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [selectedRoom, setSelectedRoom] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [attendees, setAttendees] = useState("1");
  const [initialPaymentReference, setInitialPaymentReference] = useState("");
  const [bookingSaving, setBookingSaving] = useState(false);

  // =====================================
  // 1. CHECK SUPABASE LOGIN
  // =====================================
  useEffect(() => {
    let mounted = true;

    async function verifySession(session: { access_token: string; user: { email?: string } } | null) {
      if (window.sessionStorage.getItem(SESSION_EXPIRED_KEY) === "true") {
        router.replace("/login?reason=idle");
        return;
      }

      if (!session) {
        router.replace("/login");
        return;
      }

      try {
        const profile = await apiRequest<UserProfile>(
          session.access_token,
          "/api/me/"
        );
        if (!mounted) return;
        if (!profile.is_admin) {
          setAdminVerified(false);
          router.replace("/rooms");
          return;
        }
        setAdminVerified(true);
        setToken(session.access_token);
        setStaffEmail(session.user.email || "");
        setPageError("");
      } catch (error) {
        if (mounted) {
          setAdminVerified(false);
          setPageError(
            error instanceof Error ? error.message : "Could not verify admin access."
          );
        }
      } finally {
        if (mounted) setAuthLoading(false);
      }
    }

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        if (mounted) {
          setPageError(error.message);
          setAuthLoading(false);
        }
        return;
      }
      if (mounted) void verifySession(data.session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthLoading(true);
      void verifySession(session);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [router]);

  // =====================================
  // 2. LOAD ROOMS AND BOOKINGS
  // =====================================
  async function refreshData(currentToken = token) {
    if (!currentToken) return;

    setPageError("");

    const [roomsData, bookingsData] = await Promise.all([
      apiRequestAll<Room>(currentToken, "/api/rooms/?page_size=100"),
      apiRequestAll<Booking>(currentToken, "/api/bookings/?page_size=100"),
    ]);

    setRooms(roomsData);
    setBookings(bookingsData);
  }

  useEffect(() => {
    if (!token) return;

    let mounted = true;

    async function loadData() {
      setLoading(true);
      setPageError("");

      try {
        const [roomsData, bookingsData, settingsData] = await Promise.all([
          apiRequestAll<Room>(token, "/api/rooms/?page_size=100"),
          apiRequestAll<Booking>(token, "/api/bookings/?page_size=100"),
          apiRequest<PaymentSettings>(token, "/api/settings/payment/"),
        ]);

        if (!mounted) return;

        setRooms(roomsData);
        setBookings(bookingsData);
        setPaymentInstructions(settingsData.payment_instructions);
      } catch (error) {
        if (mounted) {
          setPageError(
            error instanceof Error ? error.message : "Failed to load data."
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void loadData();

    return () => {
      mounted = false;
    };
  }, [token]);

  // =====================================
  // 3. ROOM CREATE
  // =====================================
  function openCreateRoom() {
    setEditingRoom(null);
    setRoomName("");
    setRoomCapacity("10");
    setRoomHourlyRate("");
    setRoomImageUrl("");
    setPageError("");
    setShowRoomForm(true);
  }

  function openEditRoom(room: Room) {
    setEditingRoom(room);
    setRoomName(room.name);
    setRoomCapacity(String(room.capacity));
    setRoomHourlyRate(String(room.hourly_rate));
    setRoomImageUrl(room.image_url);
    setPageError("");
    setShowRoomForm(true);
  }

  async function saveRoom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!token) return;

    const capacity = Number(roomCapacity);
    const hourlyRate = Number(roomHourlyRate);
    const imageUrl = roomImageUrl.trim();

    if (
      !roomName.trim() ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      !Number.isSafeInteger(hourlyRate) ||
      hourlyRate < 1 ||
      (imageUrl && !imageUrl.toLowerCase().startsWith("https://"))
    ) {
      setPageError(
        "Enter a valid room name, capacity, and hourly price in RWF. Room photo URLs must use HTTPS."
      );
      return;
    }

    setRoomSaving(true);
    setPageError("");
    setNotice("");

    try {
      const body = {
        name: roomName.trim(),
        capacity,
        hourly_rate: hourlyRate,
        image_url: imageUrl,
      };

      if (editingRoom) {
        await apiRequest(
          token,
          `/api/rooms/${editingRoom.id}/`,
          { method: "PATCH", body }
        );
        setNotice("Room updated successfully.");
      } else {
        await apiRequest(
          token,
          "/api/rooms/",
          { method: "POST", body }
        );
        setNotice("Room created successfully.");
      }

      setShowRoomForm(false);
      await refreshData();
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Could not save room."
      );
    } finally {
      setRoomSaving(false);
    }
  }

  // =====================================
  // 4. ROOM DELETE
  // =====================================
  async function deleteRoom(room: Room) {
    if (!token) return;

    const confirmed = window.confirm(
      `Are you sure you want to delete "${room.name}"?`
    );

    if (!confirmed) return;

    setPageError("");
    setNotice("");

    try {
      await apiRequest(
        token,
        `/api/rooms/${room.id}/`,
        { method: "DELETE" }
      );

      setNotice("Room deleted successfully.");
      await refreshData();
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Could not delete room."
      );
    }
  }

  async function savePaymentInstructions(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;

    setSettingsSaving(true);
    setPageError("");
    setNotice("");
    try {
      const settings = await apiRequest<PaymentSettings>(
        token,
        "/api/settings/payment/",
        {
          method: "PATCH",
          body: { payment_instructions: paymentInstructions },
        }
      );
      setPaymentInstructions(settings.payment_instructions);
      setNotice("Payment instructions updated.");
    } catch (error) {
      setPageError(
        error instanceof Error
          ? error.message
          : "Could not update payment instructions."
      );
    } finally {
      setSettingsSaving(false);
    }
  }

  async function reviewPayment(booking: Booking, action: "approve" | "reject") {
    if (!token) return;
    setPageError("");
    setNotice("");
    try {
      await apiRequest(
        token,
        `/api/bookings/${booking.id}/payment-review/`,
        { method: "POST", body: { action } }
      );
      setNotice(
        action === "approve"
          ? "Payment confirmed."
          : "Payment rejected and booking cancelled."
      );
      await refreshData();
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Could not review payment."
      );
    }
  }

  // =====================================
  // 5. BOOKING CREATE / EDIT
  // =====================================
  function resetBookingForm() {
    setEditingBooking(null);
    setSelectedRoom("");
    setStartTime("");
    setEndTime("");
    setAttendees("1");
    setInitialPaymentReference("");
    setShowBookingForm(false);
  }

  function openCreateBooking() {
    setEditingBooking(null);
    setSelectedRoom(rooms.length ? String(rooms[0].id) : "");
    setStartTime("");
    setEndTime("");
    setAttendees("1");
    setInitialPaymentReference("");
    setPageError("");
    setShowBookingForm(true);
  }

  function openEditBooking(booking: Booking) {
    const roomId = getBookingRoomId(booking);

    setEditingBooking(booking);
    setSelectedRoom(roomId !== undefined ? String(roomId) : "");
    setStartTime(toDateTimeInput(booking.start_time));
    setEndTime(toDateTimeInput(booking.end_time));
    setAttendees(String(booking.attendees));
    setInitialPaymentReference("");

    setPageError("");
    setShowBookingForm(true);
  }

  async function saveBooking(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!token) return;

    const attendeeCount = Number(attendees);

    if (
      !selectedRoom ||
      !startTime ||
      !endTime ||
      !Number.isInteger(attendeeCount) ||
      attendeeCount < 1
    ) {
      setPageError("Please complete all booking fields correctly.");
      return;
    }

    const start = new Date(startTime);
    const end = new Date(endTime);

    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end <= start
    ) {
      setPageError("End time must be later than start time.");
      return;
    }

    setBookingSaving(true);
    setPageError("");
    setNotice("");

    try {
      const body = {
        room: Number(selectedRoom),
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        attendees: attendeeCount,
        ...(initialPaymentReference.trim()
          ? { initial_payment_reference: initialPaymentReference.trim() }
          : {}),
      };

      if (editingBooking) {
        await apiRequest(
          token,
          `/api/bookings/${editingBooking.id}/`,
          { method: "PATCH", body }
        );

        setNotice("Booking updated successfully.");
      } else {
        await apiRequest(
          token,
          "/api/bookings/",
          { method: "POST", body }
        );

        setNotice("Booking created successfully.");
      }

      resetBookingForm();
      await refreshData();
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Could not save booking."
      );
    } finally {
      setBookingSaving(false);
    }
  }

  // =====================================
  // 6. BOOKING DELETE
  // =====================================
  async function deleteBooking(booking: Booking) {
    if (!token) return;

    const confirmed = window.confirm(
      "Are you sure you want to cancel this booking?"
    );

    if (!confirmed) return;

    setPageError("");
    setNotice("");

    try {
      await apiRequest(
        token,
        `/api/bookings/${booking.id}/`,
        { method: "DELETE" }
      );

      setNotice("Booking cancelled successfully.");
      await refreshData();
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Could not cancel booking."
      );
    }
  }

  // =====================================
  // 7. LOGOUT
  // =====================================
  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  // =====================================
  // 8. FIND ROOM NAME
  // =====================================
  function bookingRoomName(booking: Booking) {
    const roomId = getBookingRoomId(booking);

    const room = rooms.find(
      (item) => String(item.id) === String(roomId)
    );

    return (
      room?.name ||
      booking.room_name ||
      `Room #${roomId ?? "Unknown"}`
    );
  }

  const selectedBookingRoom = rooms.find(
    (room) => String(room.id) === selectedRoom
  );
  const bookingStartsSoon =
    Boolean(startTime) &&
    new Date(startTime).getTime() <= now + 3 * 24 * 60 * 60 * 1000;

  // =====================================
  // AUTH LOADING
  // =====================================
  if (authLoading || (token && loading)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-lg text-slate-600">Loading Staff Panel...</p>
      </main>
    );
  }

  if (!adminVerified) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <p role="alert" className="max-w-lg rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {pageError || "Admin access is required to open this dashboard."}
        </p>
      </main>
    );
  }

  // =====================================
  // MAIN STAFF PANEL
  // =====================================
  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8">

      <div className="mx-auto max-w-7xl">

        {/* HEADER */}
        <header className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">

          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
              Workplace Management
            </p>

            <h1 className="mt-1 text-3xl font-bold text-slate-800">
              Admin Dashboard
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Review all reservations, verify payments, and manage meeting rooms.
            </p>
          </div>

          <div className="flex items-center gap-3">

            <div className="text-right">
              <p className="text-xs text-slate-500">Logged in as</p>
              <p className="max-w-48 truncate text-sm font-semibold text-slate-700">
                {staffEmail}
              </p>
            </div>

            <button
              onClick={handleLogout}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Logout
            </button>

          </div>
        </header>

        {/* ERROR MESSAGE */}
        {pageError && (
          <div className="mb-5 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <p>{pageError}</p>
            <button
              onClick={() => setPageError("")}
              aria-label="Close error"
            >
              ✕
            </button>
          </div>
        )}

        {/* SUCCESS MESSAGE */}
        {notice && (
          <div className="mb-5 flex items-start justify-between gap-3 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
            <p>✓ {notice}</p>
            <button
              onClick={() => setNotice("")}
              aria-label="Close message"
            >
              ✕
            </button>
          </div>
        )}

        {/* STATISTICS */}
        <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2">

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Rooms</p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {rooms.length}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Bookings Returned by API</p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {bookings.length}
            </p>
          </div>

        </section>

        <form
          onSubmit={savePaymentInstructions}
          className="mb-8 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <label htmlFor="payment-instructions" className="block text-sm font-bold text-slate-800">
            Payment instructions shown to users
          </label>
          <p className="mt-1 text-sm text-slate-500">
            Add the verified payment recipient, method, and account/phone number.
          </p>
          <textarea
            id="payment-instructions"
            required
            rows={3}
            value={paymentInstructions}
            onChange={(event) => setPaymentInstructions(event.target.value)}
            className="mt-3 w-full rounded-lg border border-slate-300 p-3 outline-none focus:border-[#a4744f]"
          />
          <button
            type="submit"
            disabled={settingsSaving}
            className="mt-3 rounded-lg bg-[#6f4e3d] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4a3023] disabled:opacity-50"
          >
            {settingsSaving ? "Saving..." : "Save payment instructions"}
          </button>
        </form>

        <aside className="mb-8 rounded-xl border border-[#e7ddd4] bg-[#fbf8f5] p-5 text-sm text-[#5c4032]">
          <h2 className="font-bold">How to run the booking system</h2>
          <ol className="mt-2 list-inside list-decimal space-y-1 text-[#806f67]">
            <li>Set a positive hourly RWF price for each room before users book it.</li>
            <li>Keep the payment instructions above current and verified.</li>
            <li>Review submitted transaction references in All Bookings.</li>
            <li>Unpaid reservations are cancelled at their deadline by the scheduled expiry job.</li>
          </ol>
        </aside>

        {/* TABS */}
        <div className="mb-6 flex flex-wrap gap-3 border-b border-slate-200">

          <button
            onClick={() => {
              setActiveTab("rooms");
              setPageError("");
            }}
            className={`border-b-2 px-5 py-3 text-sm font-semibold ${
              activeTab === "rooms"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Meeting Rooms
          </button>

          <button
            onClick={() => {
              setActiveTab("bookings");
              setPageError("");
            }}
            className={`border-b-2 px-5 py-3 text-sm font-semibold ${
              activeTab === "bookings"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            All Bookings
          </button>

        </div>

        {/* =================================
            ROOM MANAGEMENT
        ================================= */}
        {activeTab === "rooms" && (

          <section>

            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">

              <div>
                <h2 className="text-xl font-bold text-slate-800">
                  Manage Meeting Rooms
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Create, view, update and delete rooms.
                </p>
              </div>

              <button
                onClick={openCreateRoom}
                className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
              >
                + Add New Room
              </button>

            </div>

            {/* ROOM FORM */}
            {showRoomForm && (

              <div className="mb-6 rounded-xl border border-blue-200 bg-white p-6 shadow-sm">

                <h3 className="mb-5 text-lg font-bold text-slate-800">
                  {editingRoom ? "Update Room" : "Create New Room"}
                </h3>

                <form onSubmit={saveRoom} className="grid gap-4 sm:grid-cols-2">

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Room Name
                    </label>

                    <input
                      required
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Example: Conference Room A"
                      className="w-full rounded-lg border border-slate-300 p-3 outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Capacity
                    </label>

                    <input
                      required
                      type="number"
                      min="1"
                      step="1"
                      value={roomCapacity}
                      onChange={(e) => setRoomCapacity(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-3 outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold">
                      Hourly Price (RWF)
                    </label>
                    <input
                      required
                      type="number"
                      min="1"
                      step="1"
                      value={roomHourlyRate}
                      onChange={(e) => setRoomHourlyRate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-3"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-2 block text-sm font-semibold">
                      Room Photo URL (optional)
                    </label>
                    <input
                      type="url"
                      value={roomImageUrl}
                      onChange={(e) => setRoomImageUrl(e.target.value)}
                      placeholder="https://example.com/room-photo.jpg"
                      className="w-full rounded-lg border border-slate-300 p-3 outline-none focus:border-blue-500"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Use a public HTTPS image link. The Gallery uses a default photo if this is empty.
                    </p>
                  </div>

                  <div className="flex gap-3 sm:col-span-2">

                    <button
                      type="submit"
                      disabled={roomSaving}
                      className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {roomSaving
                        ? "Saving..."
                        : editingRoom
                        ? "Update Room"
                        : "Create Room"}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowRoomForm(false)}
                      className="rounded-lg border px-5 py-3 text-sm font-semibold text-slate-600"
                    >
                      Cancel
                    </button>

                  </div>

                </form>
              </div>
            )}

            {/* ROOM TABLE */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

              {rooms.length === 0 ? (

                <div className="p-12 text-center">
                  <h3 className="font-semibold text-slate-700">
                    No rooms available
                  </h3>
                  <p className="mt-2 text-sm text-slate-500">
                    Create your first meeting room.
                  </p>
                </div>

              ) : (

                <div className="overflow-x-auto">

                  <table className="w-full min-w-[600px] text-left">

                    <thead className="bg-slate-50 text-sm text-slate-600">
                      <tr>
                        <th className="p-4">Room ID</th>
                        <th className="p-4">Room Name</th>
                        <th className="p-4">Capacity</th>
                        <th className="p-4">Price / hour</th>
                        <th className="p-4 text-right">Actions</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">

                      {rooms.map((room) => (

                        <tr key={room.id} className="hover:bg-slate-50">

                          <td className="p-4 text-sm text-slate-500">
                            {room.id}
                          </td>

                          <td className="p-4 font-semibold text-slate-800">
                            {room.name}
                          </td>

                          <td className="p-4 text-sm text-slate-600">
                            {room.capacity} people
                          </td>

                          <td className="p-4 text-sm font-semibold text-slate-700">
                            {new Intl.NumberFormat("en-RW").format(room.hourly_rate)} RWF
                          </td>

                          <td className="p-4">

                            <div className="flex justify-end gap-2">

                              <button
                                onClick={() => openEditRoom(room)}
                                className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-100"
                              >
                                Edit
                              </button>

                              <button
                                onClick={() => deleteRoom(room)}
                                className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100"
                              >
                                Delete
                              </button>

                            </div>

                          </td>
                        </tr>

                      ))}

                    </tbody>
                  </table>

                </div>
              )}

            </div>

          </section>
        )}

        {/* =================================
            BOOKING MANAGEMENT
        ================================= */}
        {activeTab === "bookings" && (

          <section>

            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">

              <div>
                <h2 className="text-xl font-bold text-slate-800">
                  All Reservations
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Review bookings, payments, and reservation status for every user.
                </p>
              </div>

              <button
                onClick={openCreateBooking}
                disabled={rooms.length === 0}
                className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                + New Booking
              </button>

            </div>

            {/* BOOKING FORM */}
            {showBookingForm && (

              <div className="mb-6 rounded-xl border border-blue-200 bg-white p-6 shadow-sm">

                <h3 className="mb-5 text-lg font-bold text-slate-800">
                  {editingBooking ? "Update Booking" : "Create Booking"}
                </h3>

                {rooms.length === 0 ? (
                  <p className="text-sm text-red-600">
                    Add a room before making a booking.
                  </p>
                ) : (

                  <form onSubmit={saveBooking} className="grid gap-4 sm:grid-cols-2">

                    <div className="sm:col-span-2">
                      <label className="mb-2 block text-sm font-semibold">
                        Select Meeting Room
                      </label>

                      <select
                        required
                        value={selectedRoom}
                        onChange={(e) => setSelectedRoom(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white p-3"
                      >
                        <option value="">Choose a room</option>

                        {rooms.map((room) => (
                          <option key={room.id} value={room.id}>
                            {room.name} · {room.capacity} people · {new Intl.NumberFormat("en-RW").format(room.hourly_rate)} RWF/hour
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-semibold">
                        Start Time
                      </label>

                      <input
                        required
                        type="datetime-local"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-3"
                      />
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-semibold">
                        End Time
                      </label>

                      <input
                        required
                        type="datetime-local"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-3"
                      />
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-semibold">
                        Number of Attendees
                      </label>

                      <input
                        required
                        type="number"
                        min="1"
                        step="1"
                        value={attendees}
                        onChange={(e) => setAttendees(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-3"
                      />
                    </div>

                    {bookingStartsSoon && !editingBooking && (
                      <div className="sm:col-span-2">
                        <label className="mb-2 block text-sm font-semibold">
                          Payment Transaction Reference
                        </label>
                        <input
                          required
                          maxLength={120}
                          value={initialPaymentReference}
                          onChange={(e) => setInitialPaymentReference(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 p-3"
                          placeholder="Pay first and enter the transaction reference"
                        />
                      </div>
                    )}

                    {selectedBookingRoom && startTime && endTime && (
                      <p className="text-sm font-semibold text-slate-700 sm:col-span-2">
                        Estimated amount:{" "}
                        {new Intl.NumberFormat("en-RW").format(
                          Math.max(
                            0,
                            Math.round(
                              selectedBookingRoom.hourly_rate *
                                ((new Date(endTime).getTime() -
                                  new Date(startTime).getTime()) /
                                  3_600_000)
                            )
                          )
                        )}{" "}
                        RWF
                      </p>
                    )}

                    <div className="flex items-end gap-3">

                      <button
                        type="submit"
                        disabled={bookingSaving}
                        className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {bookingSaving
                          ? "Saving..."
                          : editingBooking
                          ? "Update Booking"
                          : "Create Booking"}
                      </button>

                      <button
                        type="button"
                        onClick={resetBookingForm}
                        className="rounded-lg border px-5 py-3 text-sm font-semibold text-slate-600"
                      >
                        Cancel
                      </button>

                    </div>

                  </form>
                )}

              </div>
            )}

            {/* BOOKING LIST */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

              {bookings.length === 0 ? (

                <div className="p-12 text-center">
                  <h3 className="font-semibold text-slate-700">
                    No bookings found
                  </h3>
                  <p className="mt-2 text-sm text-slate-500">
                    User bookings will appear here.
                  </p>
                </div>

              ) : (

                <div className="overflow-x-auto">

                  <table className="w-full min-w-[1300px] text-left">

                    <thead className="bg-slate-50 text-sm text-slate-600">
                      <tr>
                        <th className="p-4">ID</th>
                        <th className="p-4">Booked by</th>
                        <th className="p-4">Room</th>
                        <th className="p-4">Start Time</th>
                        <th className="p-4">End Time</th>
                        <th className="p-4">Attendees</th>
                        <th className="p-4">Amount</th>
                        <th className="p-4">Payment</th>
                        <th className="p-4">Reference</th>
                        <th className="p-4">Reservation</th>
                        <th className="p-4 text-right">Actions</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">

                      {bookings.map((booking) => (

                        <tr key={booking.id} className="hover:bg-slate-50">

                          <td className="p-4 text-sm text-slate-500">
                            {booking.id}
                          </td>

                          <td className="p-4 text-sm text-slate-600">
                            {booking.user_email || booking.user_id || "Unknown"}
                          </td>

                          <td className="p-4 font-semibold text-slate-800">
                            {bookingRoomName(booking)}
                          </td>

                          <td className="p-4 text-sm text-slate-600">
                            {new Date(booking.start_time).toLocaleString()}
                          </td>

                          <td className="p-4 text-sm text-slate-600">
                            {new Date(booking.end_time).toLocaleString()}
                          </td>

                          <td className="p-4 text-sm text-slate-600">
                            {booking.attendees}
                          </td>

                          <td className="p-4 text-sm font-semibold text-slate-700">
                            {new Intl.NumberFormat("en-RW").format(booking.amount_due)} RWF
                          </td>

                          <td className="p-4 text-sm text-slate-600">
                            {booking.payment_status}
                            {booking.payment_due_at && booking.payment_status === "PENDING" && (
                              <span className="mt-1 block text-xs text-slate-500">
                                Due {new Date(booking.payment_due_at).toLocaleString()}
                              </span>
                            )}
                          </td>

                          <td className="p-4 text-sm text-slate-600">
                            {booking.payment_reference || "—"}
                          </td>

                          <td className="p-4 text-sm text-slate-600">
                            {booking.status}
                          </td>

                          <td className="p-4">

                            <div className="flex justify-end gap-2">

                              {booking.payment_status === "REPORTED" && booking.status === "CONFIRMED" && (
                                <>
                                  <button
                                    onClick={() => reviewPayment(booking, "approve")}
                                    className="rounded-lg bg-green-700 px-3 py-2 text-sm font-semibold text-white hover:bg-green-800"
                                  >
                                    Confirm paid
                                  </button>
                                  <button
                                    onClick={() => reviewPayment(booking, "reject")}
                                    className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}

                              <button
                                onClick={() => openEditBooking(booking)}
                                disabled={booking.status !== "CONFIRMED" || booking.payment_status === "PAID" || booking.payment_status === "REPORTED"}
                                className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-40"
                              >
                                Edit
                              </button>

                              <button
                                onClick={() => deleteBooking(booking)}
                                disabled={booking.status !== "CONFIRMED"}
                                className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
                              >
                                Cancel
                              </button>

                            </div>

                          </td>

                        </tr>

                      ))}

                    </tbody>
                  </table>

                </div>
              )}

            </div>

          </section>
        )}

        {/* FOOTER */}
        <footer className="mt-10 border-t border-slate-200 pt-5 text-center text-xs text-slate-400">
          Meeting Room Booking System · Staff Panel
        </footer>

      </div>
    </main>
  );
}
