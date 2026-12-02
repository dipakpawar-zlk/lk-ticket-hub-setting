"""THE authentication seam (ADR-0006).

`get_current_user_id` is the only place that knows how a caller is identified. Sign-in is built
last (ADR-0002), so for now it fails closed: every protected endpoint answers 401.

It must return only WHO the caller is (a user id), never their role or permissions. The role and
account status are read from the database on every request in `rbac.get_current_user`, so a role
change or a disabled account takes effect on the very next request.

Do NOT add a dev login, a default admin or a bypass header here. When sign-in is built, replace
the body with the session lookup. Tests replace this function with `dependency_overrides`.
"""

import uuid

from app.errors import AppError


def get_current_user_id() -> uuid.UUID:
    raise AppError(
        401,
        "not_authenticated",
        "Sign-in is not available yet, so this action can't be used.",
    )
