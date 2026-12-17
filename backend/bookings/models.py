
from django.db import models
from django.core.validators import MinValueValidator


class Room(models.Model):
    name = models.CharField(
        max_length=100,
        unique=True
    )

    capacity = models.PositiveIntegerField(
        validators=[MinValueValidator(1)]
    )

    hourly_rate = models.PositiveBigIntegerField(default=0)

    image_url = models.URLField(max_length=1000, blank=True, default='')

    class Meta:
        db_table = 'rooms'
        ordering = ['name']

        constraints = [
            models.CheckConstraint(
                condition=models.Q(capacity__gt=0),
                name='room_capacity_positive',
            ),
        ]

    def __str__(self):
        return f"{self.name} (Capacity: {self.capacity})"


class Booking(models.Model):
    class ReservationStatus(models.TextChoices):
        CONFIRMED = 'CONFIRMED', 'Confirmed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    class PaymentStatus(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        REPORTED = 'REPORTED', 'Reported'
        PAID = 'PAID', 'Paid'
        REJECTED = 'REJECTED', 'Rejected'
        NOT_REQUIRED = 'NOT_REQUIRED', 'Not charged'

    room = models.ForeignKey(
        Room,
        on_delete=models.CASCADE,
        related_name='bookings'
    )

    user_id = models.UUIDField()
    user_email = models.EmailField(blank=True, default='')
    start_time = models.DateTimeField()
    end_time = models.DateTimeField()

    attendees = models.PositiveIntegerField(
        validators=[MinValueValidator(1)]
    )
    amount_due = models.PositiveBigIntegerField(default=0)
    payment_due_at = models.DateTimeField(null=True, blank=True)
    payment_status = models.CharField(
        max_length=12,
        choices=PaymentStatus.choices,
        default=PaymentStatus.PENDING,
    )
    payment_reference = models.CharField(max_length=120, blank=True, default='')
    payment_reported_at = models.DateTimeField(null=True, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=10,
        choices=ReservationStatus.choices,
        default=ReservationStatus.CONFIRMED,
    )

    class Meta:
        db_table = 'bookings'
        ordering = ['start_time']

        constraints = [
            models.CheckConstraint(
                condition=models.Q(
                    end_time__gt=models.F('start_time')
                ),
                name='end_after_start',
            ),
            models.CheckConstraint(
                condition=models.Q(attendees__gt=0),
                name='attendees_positive',
            ),
        ]

        indexes = [
            models.Index(
                fields=['room', 'start_time'],
                name='booking_room_start_idx',
            ),
            models.Index(
                fields=['start_time', 'end_time'],
                name='booking_time_range_idx',
            ),
            models.Index(
                fields=['status', 'payment_status', 'payment_due_at'],
                name='booking_payment_due_idx',
            ),
        ]

    def __str__(self):
        return (
            f"{self.room.name} | "
            f"{self.start_time:%Y-%m-%d %H:%M}"
        )


class BookingSettings(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    payment_instructions = models.TextField(
        default='Pay to Dulce. Contact the administrator for payment details.'
    )

    class Meta:
        db_table = 'booking_settings'

    def __str__(self):
        return 'Booking payment settings'
