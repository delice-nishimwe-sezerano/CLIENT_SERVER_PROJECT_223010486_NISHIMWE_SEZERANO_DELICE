
from django.urls import path
from . import views


urlpatterns = [
    # Room endpoints
    path(
        'rooms/',
        views.RoomListCreateView.as_view(),
        name='room-list-create'
    ),

    path(
        'rooms/availability/',
        views.RoomAvailabilityView.as_view(),
        name='room-availability'
    ),

    path(
        'rooms/<int:pk>/',
        views.RoomDetailView.as_view(),
        name='room-detail'
    ),

    # Booking endpoints
    path(
        'bookings/',
        views.BookingListCreateView.as_view(),
        name='booking-list-create'
    ),

    path(
        'bookings/<int:pk>/',
        views.BookingDetailView.as_view(),
        name='booking-detail'
    ),

    # Analytics endpoint
    path(
        'analytics/room-utilisation/',
        views.RoomUtilisationAnalyticsView.as_view(),
        name='room-utilisation-analytics'
    ),

    # Current user endpoint
    path(
        'me/',
        views.MeView.as_view(),
        name='me'
    ),
]
