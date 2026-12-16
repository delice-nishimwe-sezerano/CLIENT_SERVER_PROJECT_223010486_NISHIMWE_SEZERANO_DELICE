from django.utils import timezone

from .models import Booking


def expire_unpaid_bookings():
    return Booking.objects.filter(
        status=Booking.ReservationStatus.CONFIRMED,
        payment_status=Booking.PaymentStatus.PENDING,
        payment_due_at__lte=timezone.now(),
    ).update(status=Booking.ReservationStatus.CANCELLED)
