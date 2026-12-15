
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


class StandardResultsSetPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 100


class MeView(APIView):
    def get(self, request):
        u = request.user
        return Response({'id': str(u.id), 'email': u.email, 'role': u.role})


class RoomListCreateView(generics.ListCreateAPIView):
    queryset = Room.objects.all().order_by('name')
    serializer_class = RoomSerializer
    pagination_class = StandardResultsSetPagination

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsAdminRole()]
        return [IsStaff()]


class RoomDetailView(generics.RetrieveUpdateAPIView):
    queryset = Room.objects.all()
    serializer_class = RoomSerializer

    def get_permissions(self):
        if self.request.method in ('PUT', 'PATCH'):
            return [IsAdminRole()]
        return [IsStaff()]


class BookingListCreateView(generics.ListCreateAPIView):
    queryset = Booking.objects.select_related('room').order_by('start_time')
    serializer_class = BookingSerializer
    pagination_class = StandardResultsSetPagination

    def get_queryset(self):
        qs = super().get_queryset()
        room = self.request.query_params.get('room')
        day = parse_date(self.request.query_params.get('date', '') or '')
        if room and room.isdigit():
            qs = qs.filter(room_id=int(room))
        if day:
            start = timezone.make_aware(datetime.combine(day, time.min))
            qs = qs.filter(start_time__lt=start + timedelta(days=1), end_time__gt=start)
        if self.request.query_params.get('mine') == '1':
            qs = qs.filter(user_id=self.request.user.id)
        return qs

    def perform_create(self, serializer):
        serializer.save(user_id=self.request.user.id)


class BookingDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Booking.objects.select_related('room').all()
    serializer_class = BookingSerializer
    permission_classes = [IsStaff, IsOwnerOrAdmin]


# --------------------------------------------------
# ROOM UTILISATION ANALYTICS
# --------------------------------------------------

class RoomUtilisationAnalyticsView(APIView):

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
                        '?start_date=2026-11-01&end_date=2026-11-30'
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

        # The selected end date is inclusive.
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

        # Retrieve all bookings that overlap the selected period.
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
                'booked_hours': round(booked_hours, 2),
                'available_hours': round(period_hours, 2),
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
