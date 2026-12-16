from django.contrib import admin
from .models import BookingSettings, Room, Booking

admin.site.register(Room)
admin.site.register(Booking)
admin.site.register(BookingSettings)
