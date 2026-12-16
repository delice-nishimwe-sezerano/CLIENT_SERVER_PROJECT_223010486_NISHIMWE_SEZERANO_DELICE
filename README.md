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

## Local setup

### Django backend

1. Copy `backend/.env.example` to `backend/.env`.
2. In Supabase, open **Project Settings > Database** (or **Connect**) and set the
   database connection URL in `DATABASE_URL`. The Transaction Pooler URL on port
   `6543` is recommended for hosted Django servers that may use IPv4-only
   networking. Use the database password, not the Supabase account password.
   URL-encode special characters in the password.
3. Set `SUPABASE_URL` to the project URL and replace `SECRET_KEY` with a
   randomly generated value.
4. Install dependencies, apply Django migrations, and start the API:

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

For a Supabase Transaction Pooler URL on port `6543`, Django disables persistent
database connections and server-side cursors, which are incompatible with
transaction pooling. Direct or session-pooled PostgreSQL connections keep
Django's normal connection reuse.
