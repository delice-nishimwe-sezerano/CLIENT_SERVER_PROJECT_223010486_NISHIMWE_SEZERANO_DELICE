
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from .models import Room, Booking


class RoomSerializer(serializers.ModelSerializer):

    class Meta:
        model = Room
        fields = ['id', 'name', 'capacity', 'hourly_rate', 'image_url']

    def validate_capacity(self, value):
        if value < 1:
            raise serializers.ValidationError(
                "Room capacity must be at least 1."
            )
        return value

    def validate_image_url(self, value):
        if value and not value.lower().startswith('https://'):
            raise serializers.ValidationError(
                'Room photo URLs must use HTTPS.'
            )
        return value


class BookingSerializer(serializers.ModelSerializer):

    room_name = serializers.CharField(
        source='room.name',
        read_only=True
    )
    initial_payment_reference = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        max_length=120,
    )

    class Meta:
        model = Booking

        fields = [
            'id',
            'room',
            'room_name',
            'user_id',
            'user_email',
            'start_time',
            'end_time',
            'attendees',
            'amount_due',
            'payment_due_at',
            'payment_status',
            'payment_reference',
            'payment_reported_at',
            'paid_at',
            'status',
            'initial_payment_reference',
        ]

        read_only_fields = [
            'id',
            'user_id',
            'user_email',
            'amount_due',
            'payment_due_at',
            'payment_status',
            'payment_reference',
            'payment_reported_at',
            'paid_at',
            'status',
        ]

    def validate_booking_data(
        self,
        room,
        start_time,
        end_time,
        attendees,
        exclude_pk=None
    ):
        errors = {}

        if end_time <= start_time:
            errors['end_time'] = (
                "End time must be later than start time."
            )

        if attendees < 1:
            errors['attendees'] = (
                "At least one attendee is required."
            )

        if attendees > room.capacity:
            errors['attendees'] = (
                f"Room capacity is {room.capacity}. "
                f"You requested {attendees} attendees."
            )

        if room.hourly_rate < 1:
            errors['room'] = (
                'This room is not available for booking until its '
                'hourly rate is configured.'
            )

        if start_time <= timezone.now():
            errors['start_time'] = 'Bookings must start in the future.'

        overlapping = Booking.objects.filter(
            room=room,
            status=Booking.ReservationStatus.CONFIRMED,
            start_time__lt=end_time,
            end_time__gt=start_time
        )

        if exclude_pk:
            overlapping = overlapping.exclude(pk=exclude_pk)

        if overlapping.exists():
            errors['non_field_errors'] = (
                "This room is already booked during the selected time."
            )

        if errors:
            raise serializers.ValidationError(errors)

    def validate(self, data):
        instance = self.instance

        room = data.get(
            'room',
            instance.room if instance else None
        )

        start_time = data.get(
            'start_time',
            instance.start_time if instance else None
        )

        end_time = data.get(
            'end_time',
            instance.end_time if instance else None
        )

        attendees = data.get(
            'attendees',
            instance.attendees if instance else None
        )

        if all(v is not None for v in [
            room, start_time, end_time, attendees
        ]):
            self.validate_booking_data(
                room,
                start_time,
                end_time,
                attendees,
                exclude_pk=instance.pk if instance else None
            )

            if instance is None:
                payment_reference = data.get(
                    'initial_payment_reference',
                    ''
                ).strip()
                payment_deadline = start_time - timedelta(days=3)

                if (
                    payment_deadline <= timezone.now()
                    and not payment_reference
                ):
                    raise serializers.ValidationError({
                        'initial_payment_reference': (
                            'For bookings within three days, pay first '
                            'and enter the transaction reference.'
                        )
                    })

            else:
                if 'initial_payment_reference' in data:
                    raise serializers.ValidationError({
                        'initial_payment_reference': (
                            'Payment references must use the payment report.'
                        )
                    })

                if instance.status != Booking.ReservationStatus.CONFIRMED:
                    raise serializers.ValidationError({
                        'non_field_errors': (
                            'A cancelled booking cannot be changed.'
                        )
                    })

                if (
                    instance.payment_status == Booking.PaymentStatus.PENDING
                    and start_time - timedelta(days=3) <= timezone.now()
                    and (
                        room != instance.room
                        or start_time != instance.start_time
                        or end_time != instance.end_time
                    )
                ):
                    raise serializers.ValidationError({
                        'non_field_errors': (
                            'A pending booking cannot be rescheduled into '
                            'the three-day payment window. Cancel it and '
                            'create a new booking with a payment reference.'
                        )
                    })

                if (
                    instance.payment_status in (
                        Booking.PaymentStatus.REPORTED,
                        Booking.PaymentStatus.PAID,
                    )
                    and (
                        room != instance.room
                        or start_time != instance.start_time
                        or end_time != instance.end_time
                        or attendees != instance.attendees
                    )
                ):
                    raise serializers.ValidationError({
                        'non_field_errors': (
                            'A booking with a reported or confirmed payment '
                            'cannot be changed.'
                        )
                    })

        return data

    def create(self, validated_data):
        with transaction.atomic():
            initial_payment_reference = validated_data.pop(
                'initial_payment_reference',
                '',
            ).strip()

            try:
                room = Room.objects.select_for_update().get(
                    pk=validated_data['room'].pk
                )
            except Room.DoesNotExist:
                raise serializers.ValidationError({
                    'room': 'The selected room no longer exists.'
                })

            self.validate_booking_data(
                room=room,
                start_time=validated_data['start_time'],
                end_time=validated_data['end_time'],
                attendees=validated_data['attendees']
            )

            validated_data['room'] = room
            start_time = validated_data['start_time']
            end_time = validated_data['end_time']
            duration_hours = (
                Decimal(str((end_time - start_time).total_seconds()))
                / Decimal('3600')
            )
            amount_due = int(
                (
                    Decimal(room.hourly_rate) * duration_hours
                ).quantize(Decimal('1'), rounding=ROUND_HALF_UP)
            )
            now = timezone.now()
            payment_due_at = start_time - timedelta(days=3)

            return Booking.objects.create(
                **validated_data,
                amount_due=amount_due,
                payment_due_at=max(payment_due_at, now),
                payment_status=(
                    Booking.PaymentStatus.REPORTED
                    if initial_payment_reference
                    else Booking.PaymentStatus.PENDING
                ),
                payment_reference=initial_payment_reference,
                payment_reported_at=(
                    now if initial_payment_reference else None
                ),
            )

    def update(self, instance, validated_data):
        with transaction.atomic():

            try:
                booking = Booking.objects.select_for_update().get(
                    pk=instance.pk
                )

                room_id = validated_data.get(
                    'room',
                    booking.room
                ).pk

                room = Room.objects.select_for_update().get(
                    pk=room_id
                )

            except (Booking.DoesNotExist, Room.DoesNotExist):
                raise serializers.ValidationError(
                    "The booking or selected room no longer exists."
                )

            start_time = validated_data.get(
                'start_time',
                booking.start_time
            )

            end_time = validated_data.get(
                'end_time',
                booking.end_time
            )

            attendees = validated_data.get(
                'attendees',
                booking.attendees
            )

            self.validate_booking_data(
                room=room,
                start_time=start_time,
                end_time=end_time,
                attendees=attendees,
                exclude_pk=booking.pk
            )

            price_changed = (
                room.pk != booking.room_id
                or start_time != booking.start_time
                or end_time != booking.end_time
            )

            for attr, value in validated_data.items():
                if attr == 'room':
                    value = room

                setattr(booking, attr, value)

            if price_changed:
                duration_hours = (
                    Decimal(str((end_time - start_time).total_seconds()))
                    / Decimal('3600')
                )
                booking.amount_due = int(
                    (
                        Decimal(room.hourly_rate) * duration_hours
                    ).quantize(Decimal('1'), rounding=ROUND_HALF_UP)
                )
                booking.payment_due_at = max(
                    start_time - timedelta(days=3),
                    timezone.now(),
                )

            booking.save()

            return booking
