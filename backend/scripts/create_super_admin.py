"""Create or promote a Super Admin account securely via CLI.
Public Super Admin registration is strictly prohibited in JalGo.

Usage:
    python scripts/create_super_admin.py --name "Your Name" --email admin@jalgo.in --phone 9876543210 --password "StrongPassword!"
Or via environment variables: BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PHONE, BOOTSTRAP_ADMIN_PASSWORD.
"""
import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.constants import AccountStatus, RoleCode  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.database.bootstrap import get_role_by_code, seed_rbac_and_defaults  # noqa: E402
from app.database.session import Base, SessionLocal, engine  # noqa: E402
from app.models.auth import User, UserRoleAssignment  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a JalGo Super Admin account")
    parser.add_argument("--name", default=os.getenv("BOOTSTRAP_ADMIN_NAME"))
    parser.add_argument("--email", default=os.getenv("BOOTSTRAP_ADMIN_EMAIL"))
    parser.add_argument("--phone", default=os.getenv("BOOTSTRAP_ADMIN_PHONE"))
    parser.add_argument("--password", default=os.getenv("BOOTSTRAP_ADMIN_PASSWORD"))
    args = parser.parse_args()

    if not all([args.name, args.email, args.phone, args.password]):
        print("Error: --name, --email, --phone, and --password are required.", file=sys.stderr)
        sys.exit(1)

    if len(args.password) < 8:
        print("Error: Password must be at least 8 characters.", file=sys.stderr)
        sys.exit(1)

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_rbac_and_defaults(db)
        user = db.query(User).filter((User.phone == args.phone) | (User.email == args.email)).first()
        if user:
            print(f"Updating existing user {user.email or user.phone} with SUPER_ADMIN role...")
            user.password_hash = hash_password(args.password)
            user.account_status = AccountStatus.ACTIVE.value
        else:
            user = User(
                full_name=args.name.strip(),
                email=args.email.strip().lower(),
                phone=args.phone.strip(),
                password_hash=hash_password(args.password),
                is_phone_verified=True,
                is_email_verified=True,
                account_status=AccountStatus.ACTIVE.value,
            )
            db.add(user)
            db.flush()

        role = get_role_by_code(db, RoleCode.SUPER_ADMIN.value)
        exists = (
            db.query(UserRoleAssignment)
            .filter(UserRoleAssignment.user_id == user.id, UserRoleAssignment.role_id == role.id)
            .first()
        )
        if not exists:
            db.add(UserRoleAssignment(user_id=user.id, role_id=role.id))
        db.commit()
        print(f"SUPER_ADMIN ready: {user.full_name} ({user.email} / {user.phone})")
    finally:
        db.close()


if __name__ == "__main__":
    main()
