from functools import lru_cache
from uuid import UUID

import jwt
from jwt import PyJWKClient
from django.conf import settings
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed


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
        except (jwt.PyJWTError, KeyError, ValueError):
            raise AuthenticationFailed('Invalid or expired token.')

        email = payload.get('email')
        role = (
            'admin'
            if email and email.casefold() == settings.ADMIN_EMAIL.casefold()
            else 'staff'
        )

        return (SupabaseUser(user_id, email, role), token)

    def authenticate_header(self, request):
        return 'Bearer'