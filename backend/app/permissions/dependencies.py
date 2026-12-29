from dataclasses import dataclass, field
from typing import Optional, Set

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.constants import ADMIN_ROLES, AccountStatus, ROLE_DEFAULT_PERMISSIONS, RoleCode, SHOP_ROLES
from app.core.security import decode_token
from app.database.session import get_db
from app.models.actors import DriverProfile, ShopProfile, ShopStaff
from app.models.auth import Role, User, UserRoleAssignment

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class CurrentPrincipal:
    user: User
    roles: Set[str] = field(default_factory=set)
    permissions: Set[str] = field(default_factory=set)
    shop_id: Optional[str] = None
    driver_id: Optional[str] = None

    @property
    def is_admin(self) -> bool:
        return bool(self.roles & ADMIN_ROLES)

    @property
    def is_super_admin(self) -> bool:
        return RoleCode.SUPER_ADMIN.value in self.roles

    @property
    def is_shop_member(self) -> bool:
        return bool(self.roles & SHOP_ROLES) or self.shop_id is not None

    @property
    def is_driver(self) -> bool:
        return RoleCode.DELIVERY_PARTNER.value in self.roles or self.driver_id is not None

    def has_permission(self, code: str) -> bool:
        return "platform.manage" in self.permissions or code in self.permissions

    def primary_role(self) -> str:
        for r in [
            RoleCode.SUPER_ADMIN.value,
            RoleCode.OPERATIONS_ADMIN.value,
            RoleCode.VERIFICATION_ADMIN.value,
            RoleCode.FINANCE_ADMIN.value,
            RoleCode.SUPPORT_ADMIN.value,
            RoleCode.SHOP_OWNER.value,
            RoleCode.SHOP_MANAGER.value,
            RoleCode.SHOP_DISPATCHER.value,
            RoleCode.DELIVERY_PARTNER.value,
        ]:
            if r in self.roles:
                return r
        return next(iter(self.roles), "USER")


def resolve_principal(db: Session, user: User) -> CurrentPrincipal:
    assignments = (
        db.query(UserRoleAssignment, Role)
        .join(Role, Role.id == UserRoleAssignment.role_id)
        .filter(UserRoleAssignment.user_id == user.id)
        .all()
    )
    roles: Set[str] = set()
    perms: Set[str] = set()
    for assignment, role in assignments:
        roles.add(role.code)
        perms.update(ROLE_DEFAULT_PERMISSIONS.get(role.code, []))
        for rp in role.permissions:
            if rp.permission:
                perms.add(rp.permission.code)
        if assignment.custom_permissions:
            perms.update(assignment.custom_permissions)
        if assignment.revoked_permissions:
            perms.difference_update(assignment.revoked_permissions)

    shop_id: Optional[str] = None
    owned_shop = db.query(ShopProfile.id).filter(ShopProfile.owner_user_id == user.id).first()
    if owned_shop:
        shop_id = owned_shop[0]
    else:
        staff_row = (
            db.query(ShopStaff)
            .filter(ShopStaff.user_id == user.id, ShopStaff.is_active.is_(True))
            .first()
        )
        if staff_row:
            shop_id = staff_row.shop_id
            if staff_row.permissions:
                perms.update(staff_row.permissions)

    driver_row = db.query(DriverProfile.id).filter(DriverProfile.user_id == user.id).first()
    driver_id = driver_row[0] if driver_row else None

    return CurrentPrincipal(
        user=user,
        roles=roles,
        permissions=perms,
        shop_id=shop_id,
        driver_id=driver_id,
    )


def get_current_principal(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> CurrentPrincipal:
    token: Optional[str] = None
    if credentials and credentials.credentials:
        token = credentials.credentials
    elif request.cookies.get("jalgo_access_token"):
        token = request.cookies.get("jalgo_access_token")

    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    payload = decode_token(token)
    if not payload or payload.get("type") != "access" or not payload.get("sub"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired access token")

    user = db.query(User).filter(User.id == payload["sub"]).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found")

    if user.account_status == AccountStatus.SUSPENDED.value:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account has been suspended")

    return resolve_principal(db, user)


def require_roles(*allowed_roles: str):
    allowed = set(allowed_roles)

    def _checker(principal: CurrentPrincipal = Depends(get_current_principal)) -> CurrentPrincipal:
        if principal.is_super_admin:
            return principal
        if not (principal.roles & allowed):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have the required role for this action",
            )
        return principal

    return _checker


def require_permission(permission_code: str):
    def _checker(principal: CurrentPrincipal = Depends(get_current_principal)) -> CurrentPrincipal:
        if not principal.has_permission(permission_code):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required permission: {permission_code}",
            )
        return principal

    return _checker


def require_admin(principal: CurrentPrincipal = Depends(get_current_principal)) -> CurrentPrincipal:
    if not principal.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator access required")
    return principal


def require_shop_member(principal: CurrentPrincipal = Depends(get_current_principal)) -> CurrentPrincipal:
    if not principal.shop_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No shop profile associated with this account")
    return principal


def require_driver_profile(principal: CurrentPrincipal = Depends(get_current_principal)) -> CurrentPrincipal:
    if not principal.driver_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No driver profile associated with this account")
    return principal
