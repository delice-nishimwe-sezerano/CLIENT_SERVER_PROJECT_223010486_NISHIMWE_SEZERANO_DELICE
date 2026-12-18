import json
from functools import lru_cache
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import UUID

import jwt
from jwt import PyJWKClient
from django.conf import settings
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import APIException, AuthenticationFailed


class SupabaseUserLookupUnavailable(APIException):
    status_code = 503
    default_detail = (
        'Email verification is temporarily unavailable. Please try again.'
    )
    default_code = 'email_verification_unavailable'


class SupabaseUser:
    """Minimal user built from a verified Supabase token."""
    is_authenticated = True

    def __init__(self, user_id, email, role):
        self.id = user_id
        self.email = email
        self.role = role


@lru_cache(maxsize=1)
def _jwks_client():
    return PyJWKClient(f'{settings.SUPABASE_URL}/auth/v1/.well-known/jwks.json')


def _require_confirmed_email(token, email):
    api_key = settings.SUPABASE_ANON_KEY
    if not api_key:
        raise SupabaseUserLookupUnavailable(
            'Email verification is not configured on the server.'
        )

    request = Request(
        f'{settings.SUPABASE_URL}/auth/v1/user',
        headers={
            'Accept': 'application/json',
            'apikey': api_key,
            'Authorization': f'Bearer {token}',
        },
    )
    try:
        with urlopen(request, timeout=5) as response:
            user = json.loads(response.read())
    except HTTPError as error:
        if error.code in (401, 403):
            raise AuthenticationFailed(
                'Invalid or expired token.'
            ) from error
        raise SupabaseUserLookupUnavailable() from error
    except (OSError, URLError, ValueError) as error:
        raise SupabaseUserLookupUnavailable() from error

    confirmed_email = user.get('email') if isinstance(user, dict) else None
    if (
        not isinstance(confirmed_email, str)
        or confirmed_email.casefold() != email.casefold()
        or not (user.get('email_confirmed_at') or user.get('confirmed_at'))
    ):
        raise AuthenticationFailed(
            'Please verify your email address before signing in.'
        )


class SupabaseJWTAuthentication(BaseAuthentication):
    def authenticate(self, request):
        parts = get_authorization_header(request).split()
        if not parts or parts[0].lower() != b'bearer':
            return None
        if len(parts) != 2:
            raise AuthenticationFailed('Invalid Authorization header.')

        token = parts[1].decode()
        try:
            key = _jwks_client().get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                key.key,
                algorithms=['ES256', 'RS256'],
                audience='authenticated',
                issuer=f'{settings.SUPABASE_URL}/auth/v1',
            )
            user_id = UUID(payload['sub'])
        except jwt.PyJWKClientConnectionError as error:
            raise SupabaseUserLookupUnavailable() from error
        except (jwt.PyJWTError, KeyError, ValueError):
            raise AuthenticationFailed('Invalid or expired token.')

        email = payload.get('email')
        if not isinstance(email, str) or not email.strip():
            raise AuthenticationFailed('A valid email address is required.')

        is_admin = email.casefold() == settings.ADMIN_EMAIL.casefold()
        if not is_admin:
            _require_confirmed_email(token, email)
        role = 'admin' if is_admin else 'staff'

        return (SupabaseUser(user_id, email, role), token)

    def authenticate_header(self, request):
        return 'Bearer'