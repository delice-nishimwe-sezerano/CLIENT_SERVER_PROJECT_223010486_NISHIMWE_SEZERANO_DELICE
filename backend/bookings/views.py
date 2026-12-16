
from datetime import datetime, time, timedelta

from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_date

from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Room, Booking
from .permissions import IsAdminRole, IsOwnerOrAdmin, IsStaff
from .serializers import RoomSerializer, BookingSerializer


# ==================================================
# PAGINATION
# ==================================================

class StandardResultsSetPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 100


# ==================================================
# CURRENT USER
# ==================================================

class MeView(APIView):

    def get(self, request):
        user = request.user

        return Response({
            'id': str(user.id),
            'email': user.email,
            'role': user.role
        })


# ==================================================
# ROOM LIST AND CREATE
# GET: Staff and Admin
# POST: Admin only
# ==================================================

class RoomListCreateView(generics.ListCreateAPIView):

    queryset = Room.objects.all().order_by('name')
    serializer_class = RoomSerializer
    pagination_class = StandardResultsSetPagination

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsAdminRole()]

        return [IsStaff()]


# ==================================================
# ROOM DETAIL, UPDATE AND DELETE
# GET: Staff and Admin
# PUT/PATCH/DELETE: Admin only
# ==================================================

class RoomDetailView(generics.RetrieveUpdateDestroyAPIView):

    queryset = Room.objects.all()
    serializer_class = RoomSerializer

    def get_permissions(self):
        if self.request.method in ('PUT', 'PATCH', 'DELETE'):
            return [IsAdminRole()]

        return [IsStaff()]

    def destroy(self, request, *args, **kwargs):
        room = self.get_object()

        # Protect rooms with existing booking history.
        if Booking.objects.filter(room=room).exists():
            return Response(
                {
                    'detail': (
                        'This room cannot be deleted because '
                        'it has booking history.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        return super().destroy(request, *args, **kwargs)


# ==================================================
# ROOM AVAILABILITY
# Shows current status and bookings in selected period.
# ==================================================

class RoomAvailabilityView(APIView):

    permission_classes = [IsStaff]

    def get(self, request):

        start_value = request.query_params.get('start_date')
        end_value = request.query_params.get('end_date')

        # Validate required dates.
        if not start_value or not end_value:
            return Response(
                {
                    'detail': (
                        'Both start_date and end_date are required.'
                    ),
                    'example': (
                        '?start_date=2026-12-15&end_date=2026-12-22'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        start_date = parse_date(start_value)
        end_date = parse_date(end_value)

        if not start_date or not end_date:
            return Response(
                {
                    'detail': (
                        'Dates must use YYYY-MM-DD format.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        if end_date < start_date:
            return Response(
                {
                    'detail': (
                        'end_date cannot be earlier than start_date.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        # Selected end date is inclusive.
        current_timezone = timezone.get_current_timezone()

        period_start = datetime.combine(
            start_date,
            time.min
        )

        period_end = datetime.combine(
            end_date + timedelta(days=1),
            time.min
        )

        if settings.USE_TZ:
            period_start = timezone.make_aware(
                period_start,
                current_timezone
            )

            period_end = timezone.make_aware(
                period_end,
                current_timezone
            )

        now = timezone.now()

        # Retrieve all rooms.
        rooms = list(
            Room.objects.all().order_by('name')
        )

        room_ids = [room.id for room in rooms]

        # All bookings overlapping selected period.
        bookings = Booking.objects.filter(
            room_id__in=room_ids,
            start_time__lt=period_end,
            end_time__gt=period_start
        ).select_related('room').order_by('start_time')

        bookings_by_room = {
            room.id: []
            for room in rooms
        }

        for booking in bookings:
            bookings_by_room[booking.room_id].append(booking)

        # Find bookings happening right now.
        current_bookings = Booking.objects.filter(
            room_id__in=room_ids,
            start_time__lte=now,
            end_time__gt=now
        ).select_related('room').order_by('start_time')

        current_by_room = {}

        for booking in current_bookings:
            current_by_room.setdefault(
                booking.room_id,
                booking
            )

        # Format booking information.
        def booking_data(booking):

            duration = (
                booking.end_time - booking.start_time
            ).total_seconds() / 3600

            return {
                'id': booking.id,
                'start_time': booking.start_time.isoformat(),
                'end_time': booking.end_time.isoformat(),
                'attendees': booking.attendees,
                'duration_hours': round(duration, 2)
            }

        results = []

        for room in rooms:

            schedule = bookings_by_room[room.id]

            current = current_by_room.get(room.id)

            current_data = (
                booking_data(current)
                if current
                else None
            )

            # Find the next booking after the current time.
            upcoming = next(
                (
                    booking_data(item)
                    for item in schedule
                    if item.start_time > now
                ),
                None
            )

            results.append({

                'room_id': room.id,
                'name': room.name,
                'capacity': room.capacity,

                'status_now': (
                    'BOOKED'
                    if current
                    else 'AVAILABLE'
                ),

                'current_booking': current_data,

                'next_booking': upcoming,

                'has_bookings_in_period': bool(schedule),

                'available_for_entire_period': (
                    not bool(schedule)
                ),

                'bookings': [
                    booking_data(item)
                    for item in schedule
                ]

            })

        return Response(
            {
                'start_date': start_date.isoformat(),
                'end_date': end_date.isoformat(),
                'total_rooms': len(rooms),
                'rooms': results
            },
            status=status.HTTP_200_OK
        )


# ==================================================
# BOOKING LIST AND CREATE
# Staff can view bookings and create their own.
# ==================================================

class BookingListCreateView(generics.ListCreateAPIView):

    queryset = (
        Booking.objects
        .select_related('room')
        .order_by('start_time')
    )

    serializer_class = BookingSerializer
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):

        queryset = super().get_queryset()

        room = self.request.query_params.get('room')

        day = parse_date(
            self.request.query_params.get('date', '') or ''
        )

        # Filter by room.
        if room and room.isdigit():
            queryset = queryset.filter(
                room_id=int(room)
            )

        # Filter bookings overlapping a selected day.
        if day:

            start = datetime.combine(
                day,
                time.min
            )

            if settings.USE_TZ:
                start = timezone.make_aware(
                    start,
                    timezone.get_current_timezone()
                )

            end = start + timedelta(days=1)

            queryset = queryset.filter(
                start_time__lt=end,
                end_time__gt=start
            )

        # Return only current user's bookings when requested.
        if self.request.query_params.get('mine') == '1':

            queryset = queryset.filter(
                user_id=self.request.user.id
            )

        return queryset

    def perform_create(self, serializer):

        # Never accept user_id from frontend.
        # Use the authenticated user.
        serializer.save(
            user_id=self.request.user.id
        )


# ==================================================
# BOOKING DETAIL, UPDATE AND DELETE
# Owner or Admin only.
# ==================================================

class BookingDetailView(generics.RetrieveUpdateDestroyAPIView):

    queryset = (
        Booking.objects
        .select_related('room')
        .all()
    )

    serializer_class = BookingSerializer

    permission_classes = [
        IsStaff,
        IsOwnerOrAdmin
    ]


# ==================================================
# ROOM UTILISATION ANALYTICS
# ==================================================

class RoomUtilisationAnalyticsView(APIView):

    permission_classes = [IsStaff]

    def get(self, request):

        start_value = request.query_params.get('start_date')
        end_value = request.query_params.get('end_date')

        if not start_value or not end_value:
            return Response(
                {
                    'detail': (
                        'Both start_date and end_date are required.'
                    ),
                    'example': (
                        '?start_date=2026-12-01&end_date=2026-12-31'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        start_date = parse_date(start_value)
        end_date = parse_date(end_value)

        if not start_date or not end_date:
            return Response(
                {
                    'detail': (
                        'Dates must use YYYY-MM-DD format.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        if end_date < start_date:
            return Response(
                {
                    'detail': (
                        'end_date cannot be earlier than start_date.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        # Selected end date is inclusive.
        period_start = datetime.combine(
            start_date,
            time.min
        )

        period_end = datetime.combine(
            end_date + timedelta(days=1),
            time.min
        )

        if settings.USE_TZ:

            current_timezone = timezone.get_current_timezone()

            period_start = timezone.make_aware(
                period_start,
                current_timezone
            )

            period_end = timezone.make_aware(
                period_end,
                current_timezone
            )

        period_hours = (
            period_end - period_start
        ).total_seconds() / 3600

        rooms = list(
            Room.objects.all().order_by('name')
        )

        room_booked_hours = {
            room.id: 0.0
            for room in rooms
        }

        # Retrieve all bookings overlapping selected period.
        bookings = Booking.objects.filter(
            start_time__lt=period_end,
            end_time__gt=period_start
        ).select_related('room')

        total_booked_hours = 0.0

        for booking in bookings:

            effective_start = max(
                booking.start_time,
                period_start
            )

            effective_end = min(
                booking.end_time,
                period_end
            )

            booked_hours = max(
                0,
                (
                    effective_end - effective_start
                ).total_seconds() / 3600
            )

            room_booked_hours[booking.room_id] += booked_hours

            total_booked_hours += booked_hours

        total_available_hours = (
            len(rooms) * period_hours
        )

        overall_utilisation = (
            total_booked_hours / total_available_hours * 100
            if total_available_hours > 0
            else 0
        )

        room_results = []

        for room in rooms:

            booked_hours = room_booked_hours[room.id]

            utilisation = (
                booked_hours / period_hours * 100
                if period_hours > 0
                else 0
            )

            room_results.append({

                'room_id': room.id,
                'room_name': room.name,
                'capacity': room.capacity,

                'booked_hours': round(
                    booked_hours, 2
                ),

                'available_hours': round(
                    period_hours, 2
                ),

                'utilisation_percentage': round(
                    utilisation, 2
                )

            })

        return Response(
            {
                'period': {
                    'start_date': start_date.isoformat(),
                    'end_date': end_date.isoformat()
                },

                'total_rooms': len(rooms),

                'total_booked_hours': round(
                    total_booked_hours, 2
                ),

                'total_available_hours': round(
                    total_available_hours, 2
                ),

                'overall_utilisation_percentage': round(
                    overall_utilisation, 2
                ),

                'availability_assumption': (
                    'Each room is considered available '
                    '24 hours per calendar day.'
                ),

                'rooms': room_results
            },
            status=status.HTTP_200_OK
        )
