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

type RoomSize = "huddle" | "team" | "conference";
type CapacityFilter = "all" | RoomSize;

const ROOM_SIZES: Record<
  RoomSize,
  { label: string; range: string; image: string }
> = {
  huddle: {
    label: "Huddle room",
    range: "1–6 people",
    image: "/room-huddle.jpg",
  },
  team: {
    label: "Team room",
    range: "7–14 people",
    image: "/room-team.jpg",
  },
  conference: {
    label: "Conference room",
    range: "15+ people",
    image: "/room-conference.jpg",
  },
};

const CAPACITY_FILTERS: { id: CapacityFilter; label: string }[] = [
  { id: "all", label: "All spaces" },
  { id: "huddle", label: "Huddle · 1–6" },
  { id: "team", label: "Team · 7–14" },
  { id: "conference", label: "Conference · 15+" },
];

function getRoomSize(capacity: number): RoomSize {
  if (capacity <= 6) return "huddle";
  if (capacity <= 14) return "team";
  return "conference";
}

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
  const [activeFilter, setActiveFilter] = useState<CapacityFilter>("all");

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

  const visibleRooms = rooms.filter(
    (room) =>
      activeFilter === "all" || getRoomSize(room.capacity) === activeFilter
  );

  return (
    <main className="min-h-screen bg-[#f7f5f1] px-4 py-5 md:px-8 md:py-8">
      <div className="mx-auto max-w-7xl">
        <Nav email={email} isAdmin={isAdmin} />

        <header className="relative mt-6 overflow-hidden rounded-[2rem] bg-[#203b36] px-6 py-10 text-white shadow-[0_24px_70px_rgba(32,59,54,0.16)] md:px-12 md:py-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-32 h-96 w-96 rounded-full bg-[#a5b7a5]/15 blur-3xl"
          />
          <div className="relative max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#c8d6c6]">
              Thoughtfully designed meeting spaces
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight md:text-5xl">
              The right room makes
              <br className="hidden sm:block" /> good work happen.
            </h1>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-white/75 md:text-base">
              Find a comfortable space for a focused conversation, a growing
              team, or your next big gathering.
            </p>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <section
          aria-label="Browse meeting rooms"
          className="pb-12 pt-9 md:pt-12"
        >
          <div className="mb-7 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9a6a48]">
                Find your fit
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#26332f] md:text-3xl">
                Spaces for every gathering
              </h2>
            </div>

            <div
              aria-label="Filter rooms by capacity"
              className="flex flex-wrap gap-2"
              role="group"
            >
              {CAPACITY_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={activeFilter === filter.id}
                  onClick={() => setActiveFilter(filter.id)}
                  className={`rounded-full border px-4 py-2.5 text-sm font-medium ${
                    activeFilter === filter.id
                      ? "border-[#203b36] bg-[#203b36] text-white shadow-sm"
                      : "border-[#e5e3dd] bg-white text-[#52615b] hover:border-[#9aaa9f] hover:bg-[#f1f3ef]"
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div
              role="status"
              className="rounded-3xl border border-[#e5e3dd] bg-white p-10 text-center text-[#68746e]"
            >
              Loading room gallery...
            </div>
          ) : error ? null : rooms.length === 0 ? (
            <div className="rounded-3xl border border-[#e5e3dd] bg-white p-10 text-center">
              <h3 className="text-lg font-semibold text-[#26332f]">
                No rooms to display yet
              </h3>
              <p className="mt-2 text-sm text-[#68746e]">
                Meeting rooms will appear here once they have been added.
              </p>
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-[#68746e]" aria-live="polite">
                {visibleRooms.length}{" "}
                {visibleRooms.length === 1 ? "space" : "spaces"} available
              </p>
              {visibleRooms.length === 0 ? (
                <div className="rounded-3xl border border-[#e5e3dd] bg-white p-10 text-center">
                  <h3 className="text-lg font-semibold text-[#26332f]">
                    No rooms in this capacity range
                  </h3>
                  <p className="mt-2 text-sm text-[#68746e]">
                    Try another filter to see more meeting spaces.
                  </p>
                </div>
              ) : (
                <div
                  id="room-grid"
                  className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
                >
                  {visibleRooms.map((room) => {
                    const roomSize = ROOM_SIZES[getRoomSize(room.capacity)];
                    const fallbackImage = roomSize.image;

                    return (
                      <article
                        key={room.id}
                        className="group overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-[0_12px_36px_rgba(38,51,47,0.06)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_20px_44px_rgba(38,51,47,0.12)]"
                      >
                        <div className="relative aspect-[16/10] overflow-hidden bg-[#e9ece7]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={room.image_url || fallbackImage}
                            alt={`${room.name} — ${roomSize.label}`}
                            loading="lazy"
                            onError={(event) => {
                              event.currentTarget.src = fallbackImage;
                            }}
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 bg-gradient-to-t from-[#14231f]/55 via-transparent to-transparent"
                          />
                          <span className="absolute bottom-4 left-4 rounded-full border border-white/25 bg-[#14231f]/55 px-3 py-1.5 text-xs font-semibold tracking-wide text-white backdrop-blur-sm">
                            {roomSize.label}
                          </span>
                        </div>

                        <div className="p-5 md:p-6">
                          <h3 className="text-xl font-semibold tracking-tight text-[#26332f]">
                            {room.name}
                          </h3>
                          <div className="mt-3 flex items-center justify-between gap-3 text-sm text-[#68746e]">
                            <span>{roomSize.range}</span>
                            <span className="rounded-full bg-[#f1f3ef] px-3 py-1.5 font-medium text-[#52615b]">
                              Capacity {room.capacity}
                            </span>
                          </div>

                          <div className="mt-5 flex items-end justify-between border-t border-[#eeede8] pt-4">
                            <div>
                              <p className="text-xs text-[#87918b]">
                                Hourly rate
                              </p>
                              <p className="mt-1 text-lg font-semibold text-[#26332f]">
                                {room.hourly_rate > 0
                                  ? `${new Intl.NumberFormat("en-RW").format(room.hourly_rate)} RWF`
                                  : "Rate not set"}
                              </p>
                            </div>

                            {room.hourly_rate > 0 ? (
                              <Link
                                href={`/bookings/new?room=${room.id}`}
                                className="inline-flex items-center justify-center rounded-xl bg-[#b4774e] px-4 py-3 text-sm font-semibold text-white hover:bg-[#965f3d]"
                              >
                                Book room
                              </Link>
                            ) : (
                              <button
                                type="button"
                                disabled
                                className="cursor-not-allowed rounded-xl bg-[#eeede8] px-4 py-3 text-sm font-semibold text-[#87918b]"
                              >
                                Unavailable
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
