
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
    room = models.ForeignKey(
        Room,
        on_delete=models.CASCADE,
        related_name='bookings'
    )

    user_id = models.UUIDField()
    start_time = models.DateTimeField()
    end_time = models.DateTimeField()

    attendees = models.PositiveIntegerField(
        validators=[MinValueValidator(1)]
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
        ]

    def __str__(self):
        return (
            f"{self.room.name} | "
            f"{self.start_time:%Y-%m-%d %H:%M}"
        )
