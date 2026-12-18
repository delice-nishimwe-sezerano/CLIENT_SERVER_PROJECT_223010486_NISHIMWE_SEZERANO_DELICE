from datetime import datetime, timedelta, timezone as dt_tz
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from urllib.error import URLError
from uuid import uuid4

from django.test import TestCase, override_settings
from django.utils import timezone
from jwt.exceptions import PyJWKClientConnectionError
from rest_framework import status
from rest_framework.exceptions import APIException, AuthenticationFailed
from rest_framework.test import APIClient, APIRequestFactory

from .authentication import (
    SupabaseJWTAuthentication,
    SupabaseUser,
    _require_confirmed_email,
)
from .models import BookingSettings, Room, Booking
from .services import expire_unpaid_bookings


def make_client(role='staff', user_id=None):
    user = SupabaseUser(user_id or uuid4(), 'test@example.com', role)
    client = APIClient()
    client.force_authenticate(user=user)
    return client, user


class BookingAPITests(TestCase):

    def setUp(self):
        self.client, self.user = make_client('staff')
        self.room = Room.objects.create(
            name="Test Meeting Room",
            capacity=10,
            hourly_rate=10000,
        )
        self.start = timezone.now() + timedelta(days=5)
        self.end = self.start + timedelta(hours=1)
        self.data = {
            "room": self.room.id,
            "start_time": self.start.isoformat(),
            "end_time": self.end.isoformat(),
            "attendees": 5,
        }

    @patch("bookings.authentication._jwks_client")
    def test_jwks_connection_failure_does_not_invalidate_session(
        self,
        jwks_client,
    ):
        jwks_client.return_value.get_signing_key_from_jwt.side_effect = (
            PyJWKClientConnectionError("temporary network failure")
        )
        request = APIRequestFactory().get(
            "/api/me/",
            HTTP_AUTHORIZATION="Bearer signed-test-token",
        )

        with self.assertRaises(APIException) as raised:
            SupabaseJWTAuthentication().authenticate(request)

        self.assertEqual(raised.exception.status_code, 503)

    def make_booking(self, user_id=None):
        return Booking.objects.create(
            room=self.room, user_id=user_id or uuid4(),
            start_time=self.start, end_time=self.end, attendees=5)

    @patch("bookings.authentication.jwt.decode")
    @patch("bookings.authentication._jwks_client")
    @patch("bookings.authentication._require_confirmed_email")
    def test_only_configured_email_receives_admin_role(
        self,
        require_confirmed_email,
        jwks_client,
        decode_token,
    ):
        jwks_client.return_value.get_signing_key_from_jwt.return_value = (
            SimpleNamespace(key="test-key")
        )
        decode_token.return_value = {
            "sub": str(uuid4()),
            "email": "N.Delice5+staff2@gmail.com",
            "app_metadata": {"role": "staff"},
        }
        request = APIRequestFactory().get(
            "/api/me/",
            HTTP_AUTHORIZATION="Bearer signed-test-token",
        )
        user, _ = SupabaseJWTAuthentication().authenticate(request)
        self.assertEqual(user.role, "admin")
        require_confirmed_email.assert_not_called()

        decode_token.return_value = {
            "sub": str(uuid4()),
            "email": "someone@example.com",
            "app_metadata": {"role": "admin"},
        }
        user, _ = SupabaseJWTAuthentication().authenticate(request)
        self.assertEqual(user.role, "staff")
        require_confirmed_email.assert_called_once_with(
            "signed-test-token",
            "someone@example.com",
        )

    @override_settings(
        SUPABASE_URL="https://project.supabase.co",
        SUPABASE_ANON_KEY="publishable-key",
    )
    @patch("bookings.authentication.urlopen")
    def test_confirmed_email_is_checked_with_supabase_auth(self, open_url):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = (
            b'{"email":"user@example.com","email_confirmed_at":"2026-01-01T00:00:00Z"}'
        )
        open_url.return_value = response

        _require_confirmed_email("user-access-token", "user@example.com")

        request = open_url.call_args.args[0]
        self.assertEqual(
            request.full_url,
            "https://project.supabase.co/auth/v1/user",
        )

    @override_settings(
        SUPABASE_URL="https://project.supabase.co",
        SUPABASE_ANON_KEY="publishable-key",
    )
    @patch("bookings.authentication.urlopen")
    def test_unconfirmed_email_is_rejected(self, open_url):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = (
            b'{"email":"user@example.com","email_confirmed_at":null}'
        )
        open_url.return_value = response

        with self.assertRaisesMessage(
            AuthenticationFailed,
            "Please verify your email address before signing in.",
        ):
            _require_confirmed_email("user-access-token", "user@example.com")

    @override_settings(
        SUPABASE_URL="https://project.supabase.co",
        SUPABASE_ANON_KEY="publishable-key",
    )
    @patch("bookings.authentication.urlopen")
    def test_supabase_lookup_failure_does_not_invalidate_session(self, open_url):
        open_url.side_effect = URLError("temporary network failure")

        with self.assertRaises(APIException) as raised:
            _require_confirmed_email("user-access-token", "user@example.com")

        self.assertEqual(raised.exception.status_code, 503)

    @override_settings(SUPABASE_ANON_KEY="")
    def test_missing_supabase_key_is_not_reported_as_invalid_user(self):
        with self.assertRaises(APIException) as raised:
            _require_confirmed_email("user-access-token", "user@example.com")

        self.assertEqual(raised.exception.status_code, 503)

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

    def test_staff_can_view_rooms_but_cannot_manage_them(self):
        response = self.client.get("/api/rooms/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        created = self.client.post(
            "/api/rooms/",
            {"name": "Staff Room", "capacity": 4, "hourly_rate": 5000},
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_403_FORBIDDEN)

        updated = self.client.patch(
            f"/api/rooms/{self.room.id}/",
            {"name": "Changed Room"},
            format="json",
        )
        self.assertEqual(updated.status_code, status.HTTP_403_FORBIDDEN)

        deleted = self.client.delete(f"/api/rooms/{self.room.id}/")
        self.assertEqual(deleted.status_code, status.HTTP_403_FORBIDDEN)

    def test_staff_cannot_delete_other_users_booking(self):
        b = self.make_booking()
        r = self.client.delete(f"/api/bookings/{b.id}/")
        self.assertEqual(r.status_code, status.HTTP_404_NOT_FOUND)

    def test_owner_can_delete_own_booking(self):
        b = self.make_booking(user_id=self.user.id)
        r = self.client.delete(f"/api/bookings/{b.id}/")
        self.assertEqual(r.status_code, status.HTTP_204_NO_CONTENT)

    def test_admin_can_create_update_and_delete_room(self):
        admin, _ = make_client('admin')
        body = {
            "name": "Admin Room",
            "capacity": 6,
            "hourly_rate": 12000,
            "image_url": "https://images.example.com/meeting-room.jpg",
        }
        created = admin.post("/api/rooms/", body, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["image_url"], body["image_url"])

        room_id = created.data["id"]
        updated = admin.patch(
            f"/api/rooms/{room_id}/",
            {
                "name": "Updated Admin Room",
                "capacity": 8,
                "hourly_rate": 15000,
                "image_url": "",
            },
            format="json",
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["name"], "Updated Admin Room")
        self.assertEqual(updated.data["hourly_rate"], 15000)
        self.assertEqual(updated.data["image_url"], "")

        deleted = admin.delete(f"/api/rooms/{room_id}/")
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)

    def test_staff_cannot_delete_room_with_booking_history(self):
        self.make_booking()
        admin, _ = make_client('admin')
        r = admin.delete(f"/api/rooms/{self.room.id}/")
        self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_can_create_room(self):
        body = {"name": "Admin Room", "capacity": 6}
        admin, _ = make_client('admin')
        body["hourly_rate"] = 9000
        self.assertEqual(admin.post("/api/rooms/", body, format="json").status_code, 201)

    def test_room_photo_url_must_use_https(self):
        admin, _ = make_client('admin')
        response = admin.post(
            "/api/rooms/",
            {
                "name": "Insecure Photo Room",
                "capacity": 6,
                "hourly_rate": 9000,
                "image_url": "http://images.example.com/meeting-room.jpg",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("image_url", response.data)

    def test_user_sees_only_own_bookings_and_admin_sees_all(self):
        own_booking = self.make_booking(user_id=self.user.id)
        self.make_booking()

        user_response = self.client.get("/api/bookings/")
        self.assertEqual(user_response.status_code, status.HTTP_200_OK)
        self.assertEqual(user_response.data["count"], 1)
        self.assertEqual(user_response.data["results"][0]["id"], own_booking.id)

        admin, _ = make_client("admin")
        admin_response = admin.get("/api/bookings/")
        self.assertEqual(admin_response.status_code, status.HTTP_200_OK)
        self.assertEqual(admin_response.data["count"], 2)

    def test_user_cannot_view_another_users_booking(self):
        booking = self.make_booking()
        response = self.client.get(f"/api/bookings/{booking.id}/")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_cancelled_booking_cannot_be_updated(self):
        booking = self.make_booking(user_id=self.user.id)
        booking.status = Booking.ReservationStatus.CANCELLED
        booking.save(update_fields=["status"])

        response = self.client.patch(
            f"/api/bookings/{booking.id}/",
            {"attendees": 4},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_booking_uses_room_rate_and_returns_payment_deadline(self):
        response = self.client.post("/api/bookings/", self.data, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["amount_due"], 10000)
        self.assertEqual(response.data["payment_status"], "PENDING")
        self.assertEqual(response.data["status"], "CONFIRMED")
        self.assertIsNotNone(response.data["payment_due_at"])
        self.assertEqual(response.data["user_email"], self.user.email)

    def test_existing_booking_amount_is_not_changed_by_later_room_price_updates(self):
        created = self.client.post("/api/bookings/", self.data, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)

        self.room.hourly_rate = 20000
        self.room.save(update_fields=["hourly_rate"])

        updated = self.client.patch(
            f"/api/bookings/{created.data['id']}/",
            {"attendees": 4},
            format="json",
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["amount_due"], 10000)

    def test_short_notice_booking_requires_transaction_reference(self):
        short_start = timezone.now() + timedelta(days=2)
        body = {
            **self.data,
            "start_time": short_start.isoformat(),
            "end_time": (short_start + timedelta(hours=1)).isoformat(),
        }
        response = self.client.post("/api/bookings/", body, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("initial_payment_reference", response.data)

    def test_short_notice_booking_records_reported_payment_reference(self):
        short_start = timezone.now() + timedelta(days=2)
        body = {
            **self.data,
            "start_time": short_start.isoformat(),
            "end_time": (short_start + timedelta(hours=1)).isoformat(),
            "initial_payment_reference": "MOMO-123",
        }
        response = self.client.post("/api/bookings/", body, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["payment_status"], "REPORTED")
        self.assertEqual(response.data["payment_reference"], "MOMO-123")

    def test_payment_report_can_be_confirmed_by_admin(self):
        response = self.client.post("/api/bookings/", self.data, format="json")
        booking_id = response.data["id"]
        report = self.client.post(
            f"/api/bookings/{booking_id}/payment-report/",
            {"payment_reference": "MOMO-456"},
            format="json",
        )
        self.assertEqual(report.status_code, status.HTTP_200_OK)
        self.assertEqual(report.data["payment_status"], "REPORTED")

        admin, _ = make_client("admin")
        reviewed = admin.post(
            f"/api/bookings/{booking_id}/payment-review/",
            {"action": "approve"},
            format="json",
        )
        self.assertEqual(reviewed.status_code, status.HTTP_200_OK)
        self.assertEqual(reviewed.data["payment_status"], "PAID")

    def test_rejecting_a_payment_cancels_the_booking(self):
        body = {
            **self.data,
            "initial_payment_reference": "MOMO-REJECT",
        }
        created = self.client.post("/api/bookings/", body, format="json")
        booking_id = created.data["id"]

        admin, _ = make_client("admin")
        rejected = admin.post(
            f"/api/bookings/{booking_id}/payment-review/",
            {"action": "reject"},
            format="json",
        )
        self.assertEqual(rejected.status_code, status.HTTP_200_OK)
        self.assertEqual(rejected.data["payment_status"], "REJECTED")
        self.assertEqual(rejected.data["status"], "CANCELLED")

    def test_reported_payment_is_not_auto_cancelled(self):
        booking = self.make_booking(user_id=self.user.id)
        booking.payment_status = Booking.PaymentStatus.REPORTED
        booking.payment_due_at = timezone.now() - timedelta(minutes=1)
        booking.save(update_fields=["payment_status", "payment_due_at"])

        self.assertEqual(expire_unpaid_bookings(), 0)
        booking.refresh_from_db()
        self.assertEqual(booking.status, Booking.ReservationStatus.CONFIRMED)

    def test_overdue_booking_is_expired_before_room_conflict_check(self):
        overdue = self.make_booking(user_id=self.user.id)
        overdue.payment_due_at = timezone.now() - timedelta(minutes=1)
        overdue.save(update_fields=["payment_due_at"])

        created = self.client.post("/api/bookings/", self.data, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        overdue.refresh_from_db()
        self.assertEqual(overdue.status, Booking.ReservationStatus.CANCELLED)

    def test_staff_cannot_review_payments_or_change_instructions(self):
        booking = self.make_booking(user_id=self.user.id)
        report = self.client.post(
            f"/api/bookings/{booking.id}/payment-review/",
            {"action": "approve"},
            format="json",
        )
        self.assertEqual(report.status_code, status.HTTP_403_FORBIDDEN)

        response = self.client.patch(
            "/api/settings/payment/",
            {"payment_instructions": "Send to Dulce"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_can_update_payment_instructions(self):
        admin, _ = make_client("admin")
        response = admin.patch(
            "/api/settings/payment/",
            {"payment_instructions": "Pay to Dulce, Mobile Money 0780000000"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["payment_instructions"],
            "Pay to Dulce, Mobile Money 0780000000",
        )
        self.assertTrue(BookingSettings.objects.filter(pk=1).exists())

    def test_unpaid_bookings_are_cancelled_and_paid_bookings_are_kept(self):
        expired = self.make_booking(user_id=self.user.id)
        expired.payment_due_at = timezone.now() - timedelta(minutes=1)
        expired.save(update_fields=["payment_due_at"])

        paid = self.make_booking()
        paid.payment_status = Booking.PaymentStatus.PAID
        paid.payment_due_at = timezone.now() - timedelta(minutes=1)
        paid.save(update_fields=["payment_status", "payment_due_at"])

        count = expire_unpaid_bookings()

        expired.refresh_from_db()
        paid.refresh_from_db()
        self.assertEqual(count, 1)
        self.assertEqual(expired.status, Booking.ReservationStatus.CANCELLED)
        self.assertEqual(paid.status, Booking.ReservationStatus.CONFIRMED)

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
        admin, _ = make_client('admin')
        r = admin.get("/api/analytics/room-utilisation/"
                      "?start_date=2026-12-01&end_date=2026-12-01")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["total_booked_hours"], 1.0)
        self.assertEqual(r.data["overall_utilisation_percentage"], 4.17)

    def test_analytics_requires_dates(self):
        admin, _ = make_client('admin')
        r = admin.get("/api/analytics/room-utilisation/")
        self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

    def test_staff_cannot_view_all_booking_analytics(self):
        response = self.client.get(
            "/api/analytics/room-utilisation/"
            "?start_date=2026-12-01&end_date=2026-12-01"
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)