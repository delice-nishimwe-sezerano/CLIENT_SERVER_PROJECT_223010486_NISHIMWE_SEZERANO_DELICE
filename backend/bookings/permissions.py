from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsStaff(BasePermission):
    message = 'Staff role is required.'

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated
                    and getattr(user, 'role', None) in ('staff', 'admin'))


class IsAdminRole(BasePermission):
    message = 'Admin role is required.'

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated
                    and getattr(user, 'role', None) == 'admin')


class IsAdminOrAuthenticatedReadOnly(BasePermission):
    message = 'Only the administrator can manage rooms.'

    def has_permission(self, request, view):
        user = request.user
        if (
            not user
            or not user.is_authenticated
            or getattr(user, 'role', None) not in ('staff', 'admin')
        ):
            return False
        return (
            request.method in SAFE_METHODS
            or getattr(user, 'role', None) == 'admin'
        )


class IsOwnerOrAdmin(BasePermission):
    message = 'You can only view or change your own bookings.'

    def has_object_permission(self, request, view, obj):
        return (
            getattr(request.user, 'role', None) == 'admin'
            or obj.user_id == request.user.id
        )