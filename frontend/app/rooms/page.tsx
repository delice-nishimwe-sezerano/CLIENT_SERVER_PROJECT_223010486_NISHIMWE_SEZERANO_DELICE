
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatError } from "@/lib/errors";
import { useRequireAuth } from "@/lib/useAuth";
import Nav from "@/components/Nav";

type Room = {
  id: number;
  name: string;
  capacity: number;
  hourly_rate: number;
  image_url: string;
};

type Page = {
  count: number;
  next: string | null;
  previous: string | null;
  results: Room[];
};

type AvailabilityRoom = {
  room_id: number;
  status_now: "AVAILABLE" | "BOOKED";
};

type AvailabilityPage = {
  rooms: AvailabilityRoom[];
};

export default function RoomsPage() {
  const { ready, email, isAdmin } = useRequireAuth();

  // DATA
  const [data, setData] = useState<Page | null>(null);
  const [page, setPage] = useState(1);
  const [roomStatuses, setRoomStatuses] = useState<
    Record<number, "AVAILABLE" | "BOOKED">
  >({});

  // LOADING AND MESSAGES
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // ROOM FORM
  const [showForm, setShowForm] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [roomName, setRoomName] = useState("");
  const [capacity, setCapacity] = useState("10");
  const [hourlyRate, setHourlyRate] = useState("");
  const [imageUrl, setImageUrl] = useState("");

  // =====================================
  // LOAD ROOMS
  // =====================================

  const fetchRooms = useCallback(async (targetPage: number) => {
    const today = new Date();
    const date = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-");

    const [roomsResult, availabilityResult] = await Promise.all([
      api<Page>(`/rooms/?page=${targetPage}`),
      api<AvailabilityPage>(`/rooms/availability/?start_date=${date}&end_date=${date}`),
    ]);

    return [roomsResult, availabilityResult] as const;
  }, []);

  useEffect(() => {
    if (!ready) return;

    let active = true;
    void fetchRooms(page)
      .then(([roomsResult, availability]) => {
        if (!active) return;
        setData(roomsResult);
        setError("");
        setRoomStatuses(
          Object.fromEntries(
            availability.rooms.map((room) => [
              room.room_id,
              room.status_now,
            ])
          )
        );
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
  }, [ready, page, fetchRooms]);

  async function loadRooms(targetPage: number) {
    try {
      const [roomsResult, availability] = await fetchRooms(targetPage);
      setData(roomsResult);
      setError("");
      setRoomStatuses(
        Object.fromEntries(
          availability.rooms.map((room) => [
            room.room_id,
            room.status_now,
          ])
        )
      );
    } catch (e) {
      setError(formatError(e));
    } finally {
      setLoading(false);
    }
  }

  // =====================================
  // OPEN CREATE FORM
  // =====================================

  function openCreateForm() {
    setEditingRoom(null);
    setRoomName("");
    setCapacity("10");
    setHourlyRate("");
    setImageUrl("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  // =====================================
  // OPEN EDIT FORM
  // =====================================

  function openEditForm(room: Room) {
    setEditingRoom(room);
    setRoomName(room.name);
    setCapacity(String(room.capacity));
    setHourlyRate(String(room.hourly_rate));
    setImageUrl(room.image_url);
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  // =====================================
  // CLOSE FORM
  // =====================================

  function closeForm() {
    setShowForm(false);
    setEditingRoom(null);
    setRoomName("");
    setCapacity("10");
    setHourlyRate("");
    setImageUrl("");
    setError("");
  }

  // =====================================
  // CREATE / UPDATE ROOM
  // =====================================

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setError("");
    setSuccess("");

    const cleanName = roomName.trim();
    const roomCapacity = Number(capacity);
    const roomHourlyRate = Number(hourlyRate);
    const roomImageUrl = imageUrl.trim();

    if (!cleanName) {
      setError("Please enter a room name.");
      return;
    }

    if (!Number.isInteger(roomCapacity) || roomCapacity < 1) {
      setError("Capacity must be a positive whole number.");
      return;
    }

    if (!Number.isSafeInteger(roomHourlyRate) || roomHourlyRate < 1) {
      setError("Enter a positive hourly price in RWF.");
      return;
    }

    if (roomImageUrl && !roomImageUrl.toLowerCase().startsWith("https://")) {
      setError("Room photo URLs must use HTTPS.");
      return;
    }

    setSaving(true);

    try {
      const body = {
        name: cleanName,
        capacity: roomCapacity,
        hourly_rate: roomHourlyRate,
        image_url: roomImageUrl,
      };

      if (editingRoom) {
        // UPDATE ROOM
        await api(`/rooms/${editingRoom.id}/`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });

        setSuccess("Room updated successfully!");
        closeForm();
        setLoading(true);
        await loadRooms(page);
      } else {
        // CREATE ROOM
        await api("/rooms/", {
          method: "POST",
          body: JSON.stringify(body),
        });

        setSuccess("Room created successfully!");
        closeForm();

        // New rooms appear on the first page.
        if (page !== 1) {
          setLoading(true);
          setPage(1);
        } else {
          setLoading(true);
          await loadRooms(1);
        }
      }
    } catch (e) {
      setError(formatError(e));
    } finally {
      setSaving(false);
    }
  }

  // =====================================
  // DELETE ROOM
  // =====================================

  async function handleDelete(room: Room) {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${room.name}"?`
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setDeletingId(room.id);

    try {
      await api(`/rooms/${room.id}/`, {
        method: "DELETE",
      });

      setSuccess("Room deleted successfully!");

      if (
        data &&
        data.results.length === 1 &&
        page > 1
      ) {
        setLoading(true);
        setPage(page - 1);
      } else {
        setLoading(true);
        await loadRooms(page);
      }
    } catch (e) {
      setError(formatError(e));
    } finally {
      setDeletingId(null);
    }
  }

  // =====================================
  // AUTH CHECK
  // =====================================

  if (!ready) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-gray-600">Checking your session...</p>
      </main>
    );
  }

  // =====================================
  // MAIN PAGE
  // =====================================

  return (
    <main className="min-h-screen bg-[#f8f5f1] p-4 md:p-8">

      <div className="mx-auto max-w-6xl">

        {/* NAVIGATION */}
        <Nav email={email} isAdmin={isAdmin} />

        {/* HEADER */}
        <section className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">

          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-[#9a6a48]">
              Workplace Management
            </p>

            <h1 className="mt-2 text-3xl font-bold text-[#2d2019]">
              Meeting Room Management
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Manage, create, update and organize meeting rooms.
            </p>
          </div>

          {isAdmin && <button
            type="button"
            onClick={openCreateForm}
            className="rounded-xl bg-[#6f4e3d] px-5 py-3 font-semibold text-white shadow-[0_8px_20px_rgba(111,78,61,0.18)] hover:bg-[#4a3023]"
          >
            + Add New Room
          </button>}

        </section>

        {/* ROOM STATISTIC */}
        <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">Total Meeting Rooms</p>

            <p className="mt-2 text-3xl font-bold text-slate-800">
              {data?.count ?? 0}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">Current Page</p>

            <p className="mt-2 text-3xl font-bold text-slate-800">
              {page}
            </p>
          </div>

        </section>

        {/* SUCCESS MESSAGE */}
        {success && (
          <div className="mb-5 rounded-lg border border-green-200 bg-green-50 p-4 text-green-800">
            <p className="font-medium">✓ {success}</p>
          </div>
        )}

        {/* ERROR MESSAGE */}
        {error && (
          <div className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
            <div className="flex items-center justify-between gap-3">
              <p>{error}</p>

              <button
                type="button"
                onClick={() => setError("")}
                className="font-bold"
              >
                ×
              </button>
            </div>
          </div>
        )}

        {/* CREATE / EDIT FORM */}
        {isAdmin && showForm && (

          <section className="mb-7 rounded-2xl border border-[#dccdc0] bg-white p-6 shadow-[0_10px_35px_rgba(74,45,32,0.07)]">

            <div className="mb-5 flex items-center justify-between">

              <div>
                <h2 className="text-xl font-bold text-slate-800">
                  {editingRoom ? "Update Meeting Room" : "Create New Room"}
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  Enter the room information below.
                </p>
              </div>

              <button
                type="button"
                onClick={closeForm}
                className="text-2xl text-gray-400 hover:text-gray-700"
              >
                ×
              </button>

            </div>

            <form onSubmit={handleSave} className="space-y-5">

              <div className="grid gap-5 sm:grid-cols-2">

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Room Name
                  </label>

                  <input
                    type="text"
                    required
                    maxLength={150}
                    placeholder="Example: Conference Room A"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Room Capacity
                  </label>

                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    placeholder="Enter capacity"
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                  />

                  <p className="mt-1 text-xs text-gray-500">
                    Maximum number of people.
                  </p>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Hourly Price (RWF)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    placeholder="e.g. 15000"
                    value={hourlyRate}
                    onChange={(e) => setHourlyRate(e.target.value)}
                    className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Room Photo URL (optional)
                  </label>
                  <input
                    type="url"
                    placeholder="https://example.com/room-photo.jpg"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    className="w-full rounded-xl border border-[#d8cbbb] p-3 outline-none focus:border-[#a4744f] focus:ring-4 focus:ring-[#a4744f]/10"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Use a public HTTPS image link. The Gallery uses a default photo if this is empty.
                  </p>
                </div>

              </div>

              <div className="flex flex-wrap gap-3">

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#6f4e3d] px-6 py-3 font-semibold text-white hover:bg-[#4a3023] disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : editingRoom
                    ? "Save Changes"
                    : "Create Room"}
                </button>

                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-lg border border-gray-300 px-6 py-3 font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>

              </div>

            </form>

          </section>
        )}

        {/* ROOMS TABLE */}
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">

          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">

            <div>
              <h2 className="text-lg font-bold text-slate-800">
                All Meeting Rooms
              </h2>

              <p className="mt-1 text-sm text-gray-500">
                View and manage available rooms.
              </p>
            </div>

            <button
              type="button"
              onClick={() => { setLoading(true); void loadRooms(page); }}
              disabled={loading}
              className="rounded-lg border px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>

          </div>

          {/* LOADING */}
          {loading && (
            <div className="p-10 text-center text-gray-500">
              Loading meeting rooms...
            </div>
          )}

          {/* EMPTY STATE */}
          {!loading && !error && data?.results.length === 0 && (

            <div className="p-12 text-center">

              <h3 className="text-lg font-semibold text-gray-800">
                No Meeting Rooms Yet
              </h3>

              <p className="mt-2 text-sm text-gray-500">
                {isAdmin
                  ? "Start by creating your first meeting room."
                  : "The administrator has not added any meeting rooms yet."}
              </p>

              {isAdmin && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="mt-5 rounded-xl bg-[#6f4e3d] px-5 py-3 font-semibold text-white hover:bg-[#4a3023]"
                >
                  + Create First Room
                </button>
              )}

            </div>
          )}

          {/* DATA TABLE */}
          {!loading && data && data.results.length > 0 && (

            <div className="overflow-x-auto">

              <table className="w-full min-w-[800px] text-left">

                <thead className="bg-slate-50 text-sm text-gray-600">
                  <tr>
                    <th className="p-4">Room ID</th>
                    <th className="p-4">Room Name</th>
                    <th className="p-4">Capacity</th>
                    <th className="p-4">Price / hour</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Booking</th>
                    {isAdmin && <th className="p-4 text-right">Actions</th>}
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">

                  {data.results.map((room) => (

                    <tr
                      key={room.id}
                      className="transition hover:bg-slate-50"
                    >

                      <td className="p-4 text-sm text-gray-500">
                        #{room.id}
                      </td>

                      <td className="p-4 font-semibold text-slate-800">
                        {room.name}
                      </td>

                      <td className="p-4 text-sm text-gray-600">
                        {room.capacity} people
                      </td>

                      <td className="p-4 text-sm font-semibold text-[#5c4032]">
                        {room.hourly_rate > 0
                          ? `${new Intl.NumberFormat("en-RW").format(room.hourly_rate)} RWF`
                          : "Price not set"}
                      </td>

                      <td className="p-4">
                        {room.hourly_rate < 1 ? (
                          <span className="text-sm text-gray-500">Unavailable</span>
                        ) : roomStatuses[room.id] === "BOOKED" ? (
                          <span className="inline-flex rounded-full bg-red-100 px-3 py-1 text-sm font-semibold text-red-700">
                            Taken
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-green-100 px-3 py-1 text-sm font-semibold text-green-700">
                            Available
                          </span>
                        )}
                      </td>

                      <td className="p-4">
                        {room.hourly_rate < 1 ? (
                          <span className="text-sm text-gray-500">Unavailable</span>
                        ) : roomStatuses[room.id] === "BOOKED" ? (
                          <button
                            type="button"
                            disabled
                            className="inline-block rounded-lg bg-gray-200 px-3 py-2 text-sm font-semibold text-gray-500"
                          >
                            Already Taken
                          </button>
                        ) : (
                          <Link
                            href={`/bookings/new?room=${room.id}`}
                            className="inline-block rounded-xl bg-[#6f4e3d] px-3 py-2 text-sm font-semibold text-white hover:bg-[#4a3023]"
                          >
                            Book
                          </Link>
                        )}
                      </td>

                      {isAdmin && (
                        <td className="p-4">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditForm(room)}
                              disabled={deletingId === room.id || saving}
                              className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(room)}
                              disabled={deletingId === room.id || saving}
                              className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                            >
                              {deletingId === room.id ? "Deleting..." : "Delete"}
                            </button>
                          </div>
                        </td>
                      )}

                    </tr>

                  ))}

                </tbody>

              </table>

            </div>
          )}

          {/* PAGINATION */}
          {!loading && data && data.count > 0 && (

            <div className="flex flex-wrap items-center justify-between gap-3 border-t p-5">

              <p className="text-sm text-gray-500">
                Page {page} · {data.count} total rooms
              </p>

              <div className="flex gap-2">

                <button
                  type="button"
                  disabled={!data.previous}
                  onClick={() => setPage((current) => current - 1)}
                  className="rounded-lg border px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <button
                  type="button"
                  disabled={!data.next}
                  onClick={() => setPage((current) => current + 1)}
                  className="rounded-lg border px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>

              </div>

            </div>

          )}

        </section>

        {/* FOOTER */}
        <footer className="mt-8 text-center text-xs text-gray-400">
          Meeting Room Booking System · Staff Management
        </footer>

      </div>

    </main>
  );
}
