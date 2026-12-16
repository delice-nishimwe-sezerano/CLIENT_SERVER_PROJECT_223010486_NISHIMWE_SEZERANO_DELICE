"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { formatError } from "@/lib/errors";
import { useRequireAuth } from "@/lib/useAuth";
import Nav from "@/components/Nav";

type Room = { id: number; name: string; capacity: number; hourly_rate: number };
type Booking = {
  room: number;
  start_time: string;
  end_time: string;
};
type AvailabilityPage = {
  rooms: {
    room_id: number;
    bookings: Omit<Booking, "room">[];
  }[];
};
type RoomPage = { results: Room[] };

const HOURS = Array.from({ length: 10 }, (_, i) => 8 + i);

function localDateValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function subscribeToLocalDate(onChange: () => void) {
  const interval = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(interval);
}

function getLocalDateSnapshot() {
  return localDateValue(new Date());
}

export default function CalendarPage() {
  const { ready, email, isAdmin } = useRequireAuth();
  const router = useRouter();
  const today = useSyncExternalStore(
    subscribeToLocalDate,
    getLocalDateSnapshot,
    () => ""
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const date = selectedDate ?? today;
  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ready || !date) return;

    let active = true;

    Promise.all([
      api<RoomPage>("/rooms/?page_size=100"),
      api<AvailabilityPage>(`/rooms/availability/?start_date=${date}&end_date=${date}`),
    ])
      .then(([roomPage, availabilityPage]) => {
        if (!active) return;
        setRooms(roomPage.results);
        setBookings(
          availabilityPage.rooms.flatMap((room) =>
            room.bookings.map((booking) => ({
              ...booking,
              room: room.room_id,
            }))
          )
        );
        setError("");
      })
      .catch((requestError) => {
        if (active) setError(formatError(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ready, date]);

  function slotBooking(roomId: number, hour: number) {
    const start = new Date(`${date}T${String(hour).padStart(2, "0")}:00`);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    return bookings.find(
      (booking) =>
        booking.room === roomId &&
        new Date(booking.start_time) < end &&
        new Date(booking.end_time) > start
    );
  }

  function selectDate(value: string) {
    setLoading(true);
    setError("");
    setSelectedDate(value || localDateValue(new Date()));
  }

  function book(roomId: number, hour: number) {
    const start = `${date}T${String(hour).padStart(2, "0")}:00`;
    router.push(`/bookings/new?room=${roomId}&start=${start}`);
  }

  const bookedSlots = rooms.reduce(
    (total, room) =>
      total + HOURS.filter((hour) => slotBooking(room.id, hour)).length,
    0
  );
  const totalSlots = rooms.length * HOURS.length;
  const availableSlots = totalSlots - bookedSlots;
  const selectedDay = date
    ? new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";

  if (!ready) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm font-medium text-slate-500">
          Checking your session...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f5f1] px-4 py-6 md:px-8 md:py-8">
      <div className="mx-auto max-w-7xl">
        <Nav email={email} isAdmin={isAdmin} />

        <section className="mb-7 mt-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#9a6a48]">
              Workspace schedule
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
              Meeting room calendar
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Check room availability at a glance and choose an open time slot
              to make a booking.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Select a date
              </span>
              <input
                type="date"
                value={date}
                onChange={(event) => selectDate(event.target.value)}
                className="min-h-11 rounded-xl border border-[#d8cbbb] bg-white px-3 text-sm font-medium text-[#5c4032] shadow-sm outline-none transition focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
              />
            </label>
            <button
              type="button"
              onClick={() => selectDate(localDateValue(new Date()))}
              className="min-h-11 rounded-xl border border-[#d8cbbb] bg-white px-4 text-sm font-semibold text-[#5c4032] shadow-sm transition hover:border-[#a4744f] hover:bg-[#f4ede7] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#a4744f]/10"
            >
              Today
            </button>
          </div>
        </section>

        <section className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Meeting rooms</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              {rooms.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">Rooms on this schedule</p>
          </div>
          <div className="rounded-2xl border border-red-100 bg-white p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              Booked slots
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-red-700">
              {bookedSlots}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {selectedDay || "Selected day"}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Available slots
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-emerald-700">
              {availableSlots}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {totalSlots} hourly slots total
            </p>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100 font-bold">
              !
            </span>
            <p className="pt-0.5">{error}</p>
          </div>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-bold text-slate-900">Daily availability</h2>
              <p className="mt-1 text-sm text-slate-500">
                {selectedDay || "Choose a date to view the schedule"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm border border-red-200 bg-red-100" />
                Booked
              </span>
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm border border-emerald-200 bg-emerald-50" />
                Available · click to book
              </span>
            </div>
          </div>

          {loading && (
            <div className="flex items-center justify-center gap-3 p-12 text-sm font-medium text-slate-500">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#e7ddd4] border-t-[#6f4e3d]" />
              Loading room availability...
            </div>
          )}

          {!loading && !error && rooms.length === 0 && (
            <div className="p-12 text-center">
              <h3 className="font-semibold text-slate-800">
                No meeting rooms yet
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Rooms will appear here once they have been added.
              </p>
            </div>
          )}

          {!loading && !error && rooms.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-20 min-w-32 border-b border-r border-slate-200 bg-slate-50 px-4 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                      Time
                    </th>
                    {rooms.map((room) => (
                      <th
                        key={room.id}
                        className="min-w-40 border-b border-r border-slate-200 bg-slate-50 px-4 py-4 last:border-r-0"
                      >
                        <span className="block font-bold text-slate-800">
                          {room.name}
                        </span>
                        <span className="mt-1 block text-xs font-normal text-slate-500">
                          Capacity {room.capacity} · {new Intl.NumberFormat("en-RW").format(room.hourly_rate)} RWF/hour
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {HOURS.map((hour) => (
                    <tr key={hour}>
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-3 text-left"
                      >
                        <span className="block font-semibold text-slate-800">
                          {String(hour).padStart(2, "0")}:00
                        </span>
                        <span className="mt-1 block text-xs font-normal text-slate-400">
                          to {String(hour + 1).padStart(2, "0")}:00
                        </span>
                      </th>
                      {rooms.map((room) => {
                        const booking = slotBooking(room.id, hour);

                        return (
                          <td
                            key={room.id}
                            className="border-b border-r border-slate-100 p-2 last:border-r-0"
                          >
                            {booking ? (
                              <div
                                title={`${room.name} is booked during this time`}
                                aria-label={`${room.name} booked during this time`}
                                className="flex min-h-[76px] flex-col items-center justify-center rounded-xl border border-red-200 bg-gradient-to-br from-red-50 to-rose-100 px-3 py-2 text-center shadow-sm"
                              >
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-800">
                                  <span className="h-1.5 w-1.5 rounded-full bg-red-600" />
                                  Booked
                                </span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => book(room.id, hour)}
                                aria-label={`Book ${room.name} at ${String(hour).padStart(2, "0")}:00`}
                                className="flex min-h-[76px] w-full flex-col items-center justify-center rounded-xl border border-dashed border-emerald-200 bg-emerald-50/60 px-3 py-2 text-center text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-100"
                              >
                                <span className="text-xs font-bold">
                                  Available
                                </span>
                                <span className="mt-1 text-[11px] text-emerald-700">
                                  Click to book
                                </span>
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="py-6 text-center text-xs text-slate-400">
          Meeting Room Booking · Daily schedule
        </footer>
      </div>
    </main>
  );
}
