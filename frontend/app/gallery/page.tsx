"use client";

import { useEffect, useState } from "react";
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

type RoomPage = {
  results: Room[];
  next: string | null;
};

const FALLBACK_IMAGE = "/meeting-room.jpg";

async function loadRooms() {
  const rooms: Room[] = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const result = await api<RoomPage>(
      `/rooms/?page_size=100&page=${page}`
    );
    rooms.push(...result.results);
    hasMore = result.next !== null;
    page += 1;
  }

  return rooms;
}

export default function GalleryPage() {
  const { ready, email, isAdmin } = useRequireAuth();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ready) return;

    let active = true;
    loadRooms()
      .then((result) => {
        if (active) setRooms(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(formatError(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ready]);

  if (!ready) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-[#806f67]">Checking your session...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f5f1] p-4 md:p-8">
      <div className="mx-auto max-w-6xl">
        <Nav email={email} isAdmin={isAdmin} />

        <header className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-wide text-[#9a6a48]">
            Explore our spaces
          </p>
          <h1 className="mt-2 text-3xl font-bold text-[#2d2019]">
            Meeting Room Gallery
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#806f67]">
            Browse room photos, compare capacity and hourly rates, and choose a
            space for your next meeting.
          </p>
        </header>

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div
            role="status"
            className="rounded-2xl border border-[#e7ddd4] bg-white p-10 text-center text-[#806f67]"
          >
            Loading room gallery...
          </div>
        ) : !error && rooms.length === 0 ? (
          <div className="rounded-2xl border border-[#e7ddd4] bg-white p-10 text-center">
            <h2 className="text-lg font-semibold text-[#2d2019]">
              No rooms to display yet
            </h2>
            <p className="mt-2 text-sm text-[#806f67]">
              Meeting rooms will appear here once they have been added.
            </p>
          </div>
        ) : (
          <section
            aria-label="Meeting rooms"
            className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
          >
            {rooms.map((room) => (
              <article
                key={room.id}
                className="overflow-hidden rounded-2xl border border-[#e7ddd4] bg-white shadow-[0_10px_35px_rgba(74,45,32,0.07)]"
              >
                <div className="relative h-56 overflow-hidden bg-[#eee5dd]">
                  {/* Admin-provided image URLs can come from any HTTPS host. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={room.image_url || FALLBACK_IMAGE}
                    alt={`${room.name} meeting room`}
                    loading="lazy"
                    onError={(event) => {
                      event.currentTarget.src = FALLBACK_IMAGE;
                    }}
                    className="h-full w-full object-cover transition duration-300 hover:scale-105"
                  />
                </div>

                <div className="p-5">
                  <h2 className="text-xl font-bold text-[#2d2019]">
                    {room.name}
                  </h2>
                  <div className="mt-3 flex flex-wrap gap-2 text-sm text-[#806f67]">
                    <span className="rounded-full bg-[#f4ede7] px-3 py-1">
                      Up to {room.capacity} people
                    </span>
                    <span className="rounded-full bg-[#f4ede7] px-3 py-1">
                      {room.hourly_rate > 0
                        ? `${new Intl.NumberFormat("en-RW").format(room.hourly_rate)} RWF / hour`
                        : "Rate not set"}
                    </span>
                  </div>

                  {room.hourly_rate > 0 ? (
                    <Link
                      href={`/bookings/new?room=${room.id}`}
                      className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-[#6f4e3d] px-4 py-3 text-sm font-semibold text-white hover:bg-[#4a3023]"
                    >
                      Book this room
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="mt-5 w-full cursor-not-allowed rounded-xl bg-[#e7ddd4] px-4 py-3 text-sm font-semibold text-[#806f67]"
                    >
                      Booking unavailable
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
