
from django.db import transaction
from rest_framework import serializers

from .models import Room, Booking


class RoomSerializer(serializers.ModelSerializer):

    class Meta:
        model = Room
        fields = ['id', 'name', 'capacity']

    def validate_capacity(self, value):
        if value < 1:
            raise serializers.ValidationError(
                "Room capacity must be at least 1."
            )
        return value


class BookingSerializer(serializers.ModelSerializer):

    room_name = serializers.CharField(
        source='room.name',
        read_only=True
    )

    class Meta:
        model = Booking

        fields = [
            'id',
            'room',
            'room_name',
            'user_id',
            'start_time',
            'end_time',
            'attendees'
        ]

        read_only_fields = ['id', 'user_id']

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

        overlapping = Booking.objects.filter(
            room=room,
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

        return data

    def create(self, validated_data):
        with transaction.atomic():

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

            return Booking.objects.create(**validated_data)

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

            for attr, value in validated_data.items():
                if attr == 'room':
                    value = room

                setattr(booking, attr, value)

            booking.save()

            return booking
