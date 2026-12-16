from django.core.management.base import BaseCommand

from bookings.services import expire_unpaid_bookings


class Command(BaseCommand):
    help = 'Cancel confirmed bookings with unpaid, expired payment deadlines.'

    def handle(self, *args, **options):
        expired_count = expire_unpaid_bookings()
        self.stdout.write(
            self.style.SUCCESS(
                f'Cancelled {expired_count} unpaid booking(s).'
            )
        )
