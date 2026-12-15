
"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

// Django API
const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

// TYPES
type Room = {
  id: number | string;
  name: string;
  capacity: number;
};

type Booking = {
  id: number | string;
  room_id?: number | string;
  room?: number | string | { id: number | string; name?: string };
  room_name?: string;
  start_time: string;
  end_time: string;
  attendees: number;
};

type ApiOptions = {
  method?: string;
  body?: unknown;
};

// READ PAGINATED OR NORMAL API RESPONSE
function getItems<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];

  if (data && typeof data === "object" && "results" in data) {
    const results = (data as { results?: unknown }).results;
    return Array.isArray(results) ? (results as T[]) : [];
  }

  return [];
}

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

  const response = await fetch(`${API_URL}${endpoint}`, {
    method: options.method || "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
    },
    ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
    cache: "no-store",
  });

  const text = await response.text();

  let data: unknown = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    throw new Error(getApiError(data, response.status));
  }

  return data as T;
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

  // AUTHENTICATION
  const [token, setToken] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [authLoading, setAuthLoading] = useState(true);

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
  const [roomSaving, setRoomSaving] = useState(false);

  // BOOKING FORM
  const [showBookingForm, setShowBookingForm] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [selectedRoom, setSelectedRoom] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [attendees, setAttendees] = useState("1");
  const [bookingSaving, setBookingSaving] = useState(false);

  // =====================================
  // 1. CHECK SUPABASE LOGIN
  // =====================================
  useEffect(() => {
    let mounted = true;

    async function checkAuth() {
      const { data, error } = await supabase.auth.getSession();

      if (!mounted) return;

      if (error || !data.session) {
        router.replace("/login");
        return;
      }

      setToken(data.session.access_token);
      setStaffEmail(data.session.user.email || "");
      setAuthLoading(false);
    }

    void checkAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        router.replace("/login");
      } else {
        setToken(session.access_token);
        setStaffEmail(session.user.email || "");
      }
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
      apiRequest<unknown>(currentToken, "/api/rooms/"),
      apiRequest<unknown>(currentToken, "/api/bookings/"),
    ]);

    setRooms(getItems<Room>(roomsData));
    setBookings(getItems<Booking>(bookingsData));
  }

  useEffect(() => {
    if (!token) return;

    let mounted = true;

    async function loadData() {
      setLoading(true);
      setPageError("");

      try {
        const [roomsData, bookingsData] = await Promise.all([
          apiRequest<unknown>(token, "/api/rooms/"),
          apiRequest<unknown>(token, "/api/bookings/"),
        ]);

        if (!mounted) return;

        setRooms(getItems<Room>(roomsData));
        setBookings(getItems<Booking>(bookingsData));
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
    setPageError("");
    setShowRoomForm(true);
  }

  function openEditRoom(room: Room) {
    setEditingRoom(room);
    setRoomName(room.name);
    setRoomCapacity(String(room.capacity));
    setPageError("");
    setShowRoomForm(true);
  }

  async function saveRoom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!token) return;

    const capacity = Number(roomCapacity);

    if (!roomName.trim() || !Number.isInteger(capacity) || capacity < 1) {
      setPageError("Enter a valid room name and capacity.");
      return;
    }

    setRoomSaving(true);
    setPageError("");
    setNotice("");

    try {
      const body = {
        name: roomName.trim(),
        capacity,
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

  // =====================================
  // 5. BOOKING CREATE / EDIT
  // =====================================
  function resetBookingForm() {
    setEditingBooking(null);
    setSelectedRoom("");
    setStartTime("");
    setEndTime("");
    setAttendees("1");
    setShowBookingForm(false);
  }

  function openCreateBooking() {
    setEditingBooking(null);
    setSelectedRoom(rooms.length ? String(rooms[0].id) : "");
    setStartTime("");
    setEndTime("");
    setAttendees("1");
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
        room_id: Number(selectedRoom),
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        attendees: attendeeCount,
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
              Staff Dashboard
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Manage meeting rooms and your bookings.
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
            My Bookings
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
                  Manage My Bookings
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Create, view, update and cancel your bookings.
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
                    You must create a room before making a booking.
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
                            {room.name} (Capacity: {room.capacity})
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
                    Your meeting room bookings will appear here.
                  </p>
                </div>

              ) : (

                <div className="overflow-x-auto">

                  <table className="w-full min-w-[850px] text-left">

                    <thead className="bg-slate-50 text-sm text-slate-600">
                      <tr>
                        <th className="p-4">ID</th>
                        <th className="p-4">Room</th>
                        <th className="p-4">Start Time</th>
                        <th className="p-4">End Time</th>
                        <th className="p-4">Attendees</th>
                        <th className="p-4 text-right">Actions</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">

                      {bookings.map((booking) => (

                        <tr key={booking.id} className="hover:bg-slate-50">

                          <td className="p-4 text-sm text-slate-500">
                            {booking.id}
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

                          <td className="p-4">

                            <div className="flex justify-end gap-2">

                              <button
                                onClick={() => openEditBooking(booking)}
                                className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-100"
                              >
                                Edit
                              </button>

                              <button
                                onClick={() => deleteBooking(booking)}
                                className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100"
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
