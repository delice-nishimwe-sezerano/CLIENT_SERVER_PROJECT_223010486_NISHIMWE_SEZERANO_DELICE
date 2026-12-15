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


class IsOwnerOrAdmin(BasePermission):
    message = 'You can only change your own bookings.'

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        return request.user.role == 'admin' or obj.user_id == request.user.id