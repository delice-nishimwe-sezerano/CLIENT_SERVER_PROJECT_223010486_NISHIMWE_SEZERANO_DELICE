from datetime import datetime, timedelta, timezone as dt_tz
from uuid import uuid4

from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from .authentication import SupabaseUser
from .models import Room, Booking


def make_client(role='staff', user_id=None):
    user = SupabaseUser(user_id or uuid4(), 'test@example.com', role)
    client = APIClient()
    client.force_authenticate(user=user)
    return client, user


class BookingAPITests(TestCase):

    def setUp(self):
        self.client, self.user = make_client('staff')
        self.room = Room.objects.create(name="Test Meeting Room", capacity=10)
        self.start = timezone.now() + timedelta(days=5)
        self.end = self.start + timedelta(hours=1)
        self.data = {
            "room": self.room.id,
            "start_time": self.start.isoformat(),
            "end_time": self.end.isoformat(),
            "attendees": 5,
        }

    def make_booking(self, user_id=None):
        return Booking.objects.create(
            room=self.room, user_id=user_id or uuid4(),
            start_time=self.start, end_time=self.end, attendees=5)

    # success
    def test_successful_booking_uses_token_user(self):
        r = self.client.post("/api/bookings/", self.data, format="json")
        self.assertEqual(r.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Booking.objects.get().user_id, self.user.id)

    # bad input
    def test_overlapping_booking_rejected(self):
        self.make_booking()
        r = self.client.post("/api/bookings/", self.data, format="json")
        self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

    def test_capacity_exceeded_rejected(self):
        self.data["attendees"] = 11
        r = self.client.post("/api/bookings/", self.data, format="json")
        self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

    def test_invalid_time_rejected(self):
        self.data["end_time"] = (self.start - timedelta(minutes=30)).isoformat()
        r = self.client.post("/api/bookings/", self.data, format="json")
        self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

    def test_missing_booking_returns_404(self):
        r = self.client.get("/api/bookings/999999/")
        self.assertEqual(r.status_code, status.HTTP_404_NOT_FOUND)

    # auth and roles
    def test_no_token_returns_401(self):
        r = APIClient().get("/api/rooms/")
        self.assertEqual(r.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_wrong_role_returns_403(self):
        guest, _ = make_client('guest')
        r = guest.post("/api/bookings/", self.data, format="json")
        self.assertEqual(r.status_code, status.HTTP_403_FORBIDDEN)

    def test_guest_cannot_manage_rooms(self):
        guest, _ = make_client('guest')
        r = guest.post(
            "/api/rooms/",
            {"name": "Guest Room", "capacity": 4},
            format="json",
        )
        self.assertEqual(r.status_code, status.HTTP_403_FORBIDDEN)

    def test_staff_cannot_delete_other_users_booking(self):
        b = self.make_booking()
        r = self.client.delete(f"/api/bookings/{b.id}/")
        self.assertEqual(r.status_code, status.HTTP_403_FORBIDDEN)

    def test_owner_can_delete_own_booking(self):
        b = self.make_booking(user_id=self.user.id)
        r = self.client.delete(f"/api/bookings/{b.id}/")
        self.assertEqual(r.status_code, status.HTTP_204_NO_CONTENT)

    def test_staff_can_create_update_and_delete_room(self):
        body = {"name": "Staff Room", "capacity": 6}
        created = self.client.post("/api/rooms/", body, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)

        room_id = created.data["id"]
        updated = self.client.patch(
            f"/api/rooms/{room_id}/",
            {"name": "Updated Staff Room", "capacity": 8},
            format="json",
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["name"], "Updated Staff Room")

        deleted = self.client.delete(f"/api/rooms/{room_id}/")
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)

    def test_staff_cannot_delete_room_with_booking_history(self):
        self.make_booking()
        r = self.client.delete(f"/api/rooms/{self.room.id}/")
        self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_can_create_room(self):
        body = {"name": "Admin Room", "capacity": 6}
        admin, _ = make_client('admin')
        self.assertEqual(admin.post("/api/rooms/", body, format="json").status_code, 201)

    # pagination
    def test_rooms_are_paginated(self):
        Room.objects.bulk_create([Room(name=f"R{i}", capacity=5) for i in range(12)])
        r = self.client.get("/api/rooms/")
        self.assertEqual(r.data["count"], 13)
        self.assertEqual(len(r.data["results"]), 10)

    def test_room_availability_reports_current_booking(self):
        now = timezone.now()
        Booking.objects.create(
            room=self.room,
            user_id=self.user.id,
            start_time=now - timedelta(minutes=30),
            end_time=now + timedelta(minutes=30),
            attendees=5,
        )

        day = timezone.localtime(now).date().isoformat()
        r = self.client.get(
            f"/api/rooms/availability/?start_date={day}&end_date={day}"
        )

        self.assertEqual(r.status_code, status.HTTP_200_OK)
        room = next(
            item for item in r.data["rooms"]
            if item["room_id"] == self.room.id
        )
        self.assertEqual(room["status_now"], "BOOKED")
        self.assertIsNotNone(room["current_booking"])

    # analytics
    def test_analytics_utilisation(self):
        start = datetime(2026, 12, 1, 10, 0, tzinfo=dt_tz.utc)
        Booking.objects.create(room=self.room, user_id=uuid4(), start_time=start,
                               end_time=start + timedelta(hours=1), attendees=3)
        r = self.client.get("/api/analytics/room-utilisation/"
                            "?start_date=2026-12-01&end_date=2026-12-01")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["total_booked_hours"], 1.0)
        self.assertEqual(r.data["overall_utilisation_percentage"], 4.17)

    def test_analytics_requires_dates(self):
        r = self.client.get("/api/analytics/room-utilisation/")
        self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)