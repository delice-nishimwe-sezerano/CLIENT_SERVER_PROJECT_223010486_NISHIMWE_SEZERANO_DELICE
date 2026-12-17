# Meeting Room Booking

The application uses a single, clear data path:

- **Supabase PostgreSQL** stores rooms and bookings.
- **Django REST Framework** is the only API that reads or changes application data.
- **Supabase Auth** handles sign-in. The frontend sends its access token to Django,
  which verifies it before allowing API requests.
- **Next.js** is the frontend and calls Django using `NEXT_PUBLIC_API_URL`.

The frontend must not connect directly to PostgreSQL or use a Supabase
`service_role`/secret key. Keep the database URL and Django `SECRET_KEY` only in
the backend environment.

## Roles, room pricing, and payments

- Every authenticated account can view room availability, create bookings, and
  view only its own booking/payment details.
- Each browser tab has its own sign-in session. Opening a protected link in a
  new tab requires signing in again. A session is signed out after one minute
  without mouse, keyboard, touch, or scrolling activity.
- Non-admin accounts must verify their email before using the system. The
  administrator email remains exempt. Users and the administrator can request
  a password reset from the login page.
- `n.delice5+staff2@gmail.com` is the sole administrator by default. The API
  derives this role from the email claim in the verified Supabase token; the
  frontend does not grant administrative access. If the designated
  administrator changes, set `ADMIN_EMAIL` in the backend environment and
  update the matching email check in `frontend/lib/useAuth.ts`.
- Only the administrator can add, edit, or delete rooms, set each room's hourly
  price in whole RWF, add an optional public HTTPS room photo URL, change
  payment instructions, and review payment reports. Users can browse room
  photos, capacity, and hourly rates in the `/gallery` page after signing in.
  Rooms without a photo URL use the default meeting-room image. The admin
  dashboard is available at `/staff` after signing in.
- A booking's total is the room's hourly rate multiplied by its duration,
  rounded to the nearest whole RWF. The user sees the amount and payment
  deadline. Payment is manual: users submit a transaction reference and the
  administrator confirms it. For bookings starting within three days, the user
  must pay first and include the reference while creating the booking.
- Update the default payment instructions in the admin dashboard with the
  verified Mobile Money/bank recipient and account details before accepting
  payments. The seeded text only identifies Dulce and is not a payment account.
- Unreported payments are cancelled at their deadline. Run
  `python manage.py expire_unpaid_bookings` hourly with the same backend
  environment as the web service. Room availability and booking API requests
  also expire overdue unpaid reservations as a fallback.
- Existing bookings are kept as legacy, uncharged records by the migration.
  Existing rooms receive a zero hourly rate and must be priced by the admin
  before users can book them.

## Local setup

### Django backend

1. Copy `backend/.env.example` to `backend/.env`.
2. In Supabase, open **Project Settings > Database** (or **Connect**) and set the
   database connection URL in `DATABASE_URL`. The Transaction Pooler URL on port
   `6543` is recommended for hosted Django servers that may use IPv4-only
   networking. Use the database password, not the Supabase account password.
   URL-encode special characters in the password.
3. Set `SUPABASE_URL` to the project URL, set `SUPABASE_ANON_KEY` to the
   project's publishable/anon key, and replace `SECRET_KEY` with a randomly
   generated value.
4. In Supabase **Authentication > Providers > Email**, enable email
   confirmations. Add the frontend callback URLs ending in `/login` and
   `/reset-password` to **Authentication > URL Configuration > Redirect URLs**
   for both local development and production. Email confirmation redirects to
   `/login?confirmed=success`, while password recovery uses `/reset-password`.
   Keep the Supabase SMTP/email delivery settings
   configured so confirmation and reset messages can reach users.
5. Install dependencies, apply Django migrations, and start the API:

   ```powershell
   cd backend
   .\venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   python manage.py migrate
   python manage.py runserver 127.0.0.1:8000
   ```

   If creating the virtual environment for the first time, run
   `py -m venv venv` before activating it.

### Next.js frontend

1. Copy `frontend/.env.example` to `frontend/.env.local`.
2. Set the Supabase project URL and its **publishable/anon** key. Set
   `NEXT_PUBLIC_API_URL` to the Django API base URL, including `/api`.
3. Start the frontend:

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

## Deployment

Configure the backend environment variables from `backend/.env.example` in the
hosting provider; do not upload `.env` files. Set `DEBUG=False`, use a strong
`SECRET_KEY`, and set `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and
`CSRF_TRUSTED_ORIGINS` to the deployed domains. Configure the frontend variables
from `frontend/.env.example`, setting `NEXT_PUBLIC_API_URL` to the deployed
Django API URL.

Run `python manage.py migrate --noinput` as a deployment/release step before
serving traffic. Do not run migrations independently in every web-server
worker. Keep Supabase database credentials private and grant access through
Django's API permissions.

Schedule a separate hourly backend job for
`python manage.py expire_unpaid_bookings` so overdue reservations are cancelled
even when nobody is using the web app.

For a Supabase Transaction Pooler URL on port `6543`, Django disables persistent
database connections and server-side cursors, which are incompatible with
transaction pooling. Direct or session-pooled PostgreSQL connections keep
Django's normal connection reuse.
