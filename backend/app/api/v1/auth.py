from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.core.constants import AccountStatus, ADMIN_ROLES, ApprovalStatus, RoleCode
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_otp_code,
    generate_secure_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.core.validators import (
    check_license_vehicle_match,
    normalize_driving_license,
    normalize_indian_phone,
    normalize_vehicle_reg,
)
from app.database.bootstrap import get_role_by_code
from app.database.session import get_db
from app.models.actors import DriverProfile, DriverVehicle, ShopProfile
from app.models.auth import DeviceToken, OtpVerification, User, UserRoleAssignment, UserSession
from app.permissions.dependencies import CurrentPrincipal, get_current_principal, resolve_principal
from app.services.audit import notify_user, write_audit_log
from app.services.integrations import send_otp_msg91

router = APIRouter(prefix="/auth", tags=["Authentication"])


class ShopRegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    phone: str = Field(..., min_length=8, max_length=20)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    shop_name: str = Field(..., min_length=2, max_length=180)
    business_type: str = "WATER_PLANT"
    full_address: str = Field(..., min_length=5)
    house_number: Optional[str] = None
    street: Optional[str] = None
    landmark: Optional[str] = None
    locality: Optional[str] = None
    city: str = "Hyderabad"
    district: Optional[str] = "Hyderabad"
    state: str = "Telangana"
    pin_code: str = Field(..., min_length=4, max_length=15)
    country: str = "India"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    google_place_id: Optional[str] = None
    opening_hours: Optional[dict] = None
    water_products_offered: list[str] = Field(default_factory=list)
    daily_supply_capacity: int = 0
    current_stock_summary: int = 0
    min_order_quantity: int = 1
    service_areas: list[str] = Field(default_factory=list)
    delivery_capacity: int = 0
    drivers_required: int = 0
    gst_number: Optional[str] = None
    business_registration_number: Optional[str] = None


class DriverRegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    phone: str = Field(..., min_length=8, max_length=20)
    email: Optional[EmailStr] = None
    password: str = Field(..., min_length=8, max_length=128)
    date_of_birth: Optional[str] = None
    address: str = Field(..., min_length=5)
    city: str = "Hyderabad"
    state: str = "Telangana"
    pin_code: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    vehicle_type: str = "AUTO"
    vehicle_registration_number: str = Field(..., min_length=4, max_length=40)
    vehicle_capacity_cans: int = Field(default=10, ge=1)
    vehicle_model_name: Optional[str] = None
    license_number: str = Field(..., min_length=8, max_length=32)
    preferred_location: Optional[str] = None
    employment_type: str = "FULL_TIME"
    working_hours: Optional[dict] = None
    preferred_service_areas: list[str] = Field(default_factory=list)
    max_daily_deliveries: int = 30
    experience_years: float = 0.0


class LoginRequest(BaseModel):
    identifier: str = Field(..., description="Phone number or email address")
    password: str = Field(..., min_length=1)


class RefreshRequest(BaseModel):
    refresh_token: str


class OtpSendRequest(BaseModel):
    target: str
    channel: str = "PHONE"
    purpose: str = "REGISTRATION"


class OtpVerifyRequest(BaseModel):
    target: str
    code: str
    purpose: str = "REGISTRATION"


class PasswordResetRequest(BaseModel):
    identifier: str


class PasswordResetConfirm(BaseModel):
    token: str
    new_password: str = Field(..., min_length=8)


class DeviceTokenRequest(BaseModel):
    token: str
    platform: str = "android"


def _issue_session_tokens(db: Session, user: User, request: Request) -> dict:
    principal = resolve_principal(db, user)
    roles_list = sorted(principal.roles)
    access_token = create_access_token(subject=user.id, roles=roles_list)
    session = UserSession(
        user_id=user.id,
        refresh_token_hash="pending",
        user_agent=(request.headers.get("user-agent") or "")[:500],
        ip_address=request.client.host if request.client else None,
        expires_at=datetime.now(timezone.utc) + timedelta(days=14),
    )
    db.add(session)
    db.flush()
    refresh_token, exp = create_refresh_token(subject=user.id, session_id=session.id)
    session.refresh_token_hash = hash_token(refresh_token)
    session.expires_at = exp
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": _serialize_principal(principal),
    }


def _serialize_principal(principal: CurrentPrincipal) -> dict:
    u = principal.user
    return {
        "id": u.id,
        "full_name": u.full_name,
        "email": u.email,
        "phone": u.phone,
        "account_status": u.account_status,
        "is_phone_verified": u.is_phone_verified,
        "is_email_verified": u.is_email_verified,
        "roles": sorted(principal.roles),
        "primary_role": principal.primary_role(),
        "permissions": sorted(principal.permissions),
        "shop_id": principal.shop_id,
        "driver_id": principal.driver_id,
    }


def _notify_admins(db: Session, title: str, message: str, category: str, entity_type: str, entity_id: str) -> None:
    admin_users = (
        db.query(User.id)
        .join(UserRoleAssignment, UserRoleAssignment.user_id == User.id)
        .join(get_role_model(), get_role_model().id == UserRoleAssignment.role_id)
        .filter(get_role_model().code.in_(ADMIN_ROLES))
        .distinct()
        .all()
    )
    for (uid,) in admin_users:
        notify_user(
            db, user_id=uid, title=title, message=message,
            category=category, entity_type=entity_type, entity_id=entity_id,
        )


def get_role_model():
    from app.models.auth import Role
    return Role


@router.post("/register/shop", status_code=status.HTTP_201_CREATED)
def register_shop(payload: ShopRegisterRequest, request: Request, db: Session = Depends(get_db)):
    try:
        phone = normalize_indian_phone(payload.phone)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    if db.query(User).filter(User.phone == phone).first():
        raise HTTPException(status_code=409, detail="Mobile number is already registered")
    if db.query(User).filter(User.email == payload.email.lower().strip()).first():
        raise HTTPException(status_code=409, detail="Email address is already registered")

    user = User(
        full_name=payload.full_name.strip(),
        email=payload.email.lower().strip(),
        phone=phone,
        password_hash=hash_password(payload.password),
        account_status=AccountStatus.PENDING_VERIFICATION.value,
    )
    db.add(user)
    db.flush()

    role = get_role_by_code(db, RoleCode.SHOP_OWNER.value)
    if not role:
        raise HTTPException(status_code=500, detail="System role SHOP_OWNER not initialized")
    db.add(UserRoleAssignment(user_id=user.id, role_id=role.id))

    shop = ShopProfile(
        owner_user_id=user.id,
        shop_name=payload.shop_name.strip(),
        owner_name=payload.full_name.strip(),
        business_type=payload.business_type,
        mobile_number=phone,
        email=payload.email.lower().strip(),
        full_address=payload.full_address.strip(),
        house_number=payload.house_number,
        street=payload.street,
        landmark=payload.landmark,
        locality=payload.locality,
        city=payload.city,
        district=payload.district,
        state=payload.state,
        pin_code=payload.pin_code,
        country=payload.country,
        latitude=payload.latitude,
        longitude=payload.longitude,
        google_place_id=payload.google_place_id,
        opening_hours=payload.opening_hours,
        water_products_offered=payload.water_products_offered,
        daily_supply_capacity=payload.daily_supply_capacity,
        current_stock_summary=payload.current_stock_summary,
        min_order_quantity=payload.min_order_quantity,
        service_areas=payload.service_areas,
        delivery_capacity=payload.delivery_capacity,
        drivers_required=payload.drivers_required,
        gst_number=payload.gst_number,
        business_registration_number=payload.business_registration_number,
        approval_status=ApprovalStatus.PENDING.value,
    )
    db.add(shop)
    db.flush()

    write_audit_log(
        db, action="SHOP_REGISTERED", entity_type="SHOP", entity_id=shop.id,
        actor_user_id=user.id, actor_role=RoleCode.SHOP_OWNER.value,
        new_value={"shop_name": shop.shop_name, "city": shop.city, "approval_status": shop.approval_status},
        ip_address=request.client.host if request.client else None,
    )
    _notify_admins(
        db, "New Shop Registration",
        f"{shop.shop_name} ({shop.city}) submitted registration for verification.",
        "REGISTRATION", "SHOP", shop.id,
    )
    return _issue_session_tokens(db, user, request)


@router.post("/register/driver", status_code=status.HTTP_201_CREATED)
def register_driver(payload: DriverRegisterRequest, request: Request, db: Session = Depends(get_db)):
    try:
        phone = normalize_indian_phone(payload.phone)
        vehicle_reg = normalize_vehicle_reg(payload.vehicle_registration_number)
        license_no = normalize_driving_license(payload.license_number)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    match_info = check_license_vehicle_match(license_no, vehicle_reg)
    if not match_info["matched"]:
        raise HTTPException(status_code=400, detail=match_info["message"])

    if db.query(User).filter(User.phone == phone).first():
        raise HTTPException(status_code=409, detail="Mobile number is already registered")
    if payload.email and db.query(User).filter(User.email == payload.email.lower().strip()).first():
        raise HTTPException(status_code=409, detail="Email address is already registered")
    if db.query(DriverProfile).filter(DriverProfile.license_number == license_no).first():
        raise HTTPException(status_code=409, detail="This driving licence number is already registered")
    if db.query(DriverVehicle).filter(DriverVehicle.registration_number == vehicle_reg).first():
        raise HTTPException(status_code=409, detail="This vehicle registration number is already registered")

    dob = None
    if payload.date_of_birth:
        try:
            dob = datetime.strptime(payload.date_of_birth, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(status_code=400, detail="date_of_birth must be YYYY-MM-DD")

    user = User(
        full_name=payload.full_name.strip(),
        email=payload.email.lower().strip() if payload.email else None,
        phone=phone,
        password_hash=hash_password(payload.password),
        account_status=AccountStatus.PENDING_VERIFICATION.value,
    )
    db.add(user)
    db.flush()

    role = get_role_by_code(db, RoleCode.DELIVERY_PARTNER.value)
    if not role:
        raise HTTPException(status_code=500, detail="System role DELIVERY_PARTNER not initialized")
    db.add(UserRoleAssignment(user_id=user.id, role_id=role.id))

    driver = DriverProfile(
        user_id=user.id,
        full_name=payload.full_name.strip(),
        mobile_number=phone,
        email=payload.email.lower().strip() if payload.email else None,
        date_of_birth=dob,
        address=payload.address.strip(),
        city=payload.city,
        state=payload.state,
        pin_code=payload.pin_code,
        emergency_contact_name=payload.emergency_contact_name,
        emergency_contact_phone=payload.emergency_contact_phone,
        employment_type=payload.employment_type,
        working_hours=payload.working_hours,
        preferred_service_areas=payload.preferred_service_areas,
        preferred_location=payload.preferred_location,
        max_daily_deliveries=payload.max_daily_deliveries,
        experience_years=payload.experience_years,
        license_number=license_no,
        approval_status=ApprovalStatus.PENDING.value,
    )
    db.add(driver)
    db.flush()

    vehicle = DriverVehicle(
        driver_id=driver.id,
        vehicle_type=payload.vehicle_type,
        registration_number=vehicle_reg,
        capacity_cans=payload.vehicle_capacity_cans,
        model_name=payload.vehicle_model_name,
        is_primary=True,
    )
    db.add(vehicle)

    write_audit_log(
        db, action="DRIVER_REGISTERED", entity_type="DRIVER", entity_id=driver.id,
        actor_user_id=user.id, actor_role=RoleCode.DELIVERY_PARTNER.value,
        new_value={
            "full_name": driver.full_name,
            "city": driver.city,
            "vehicle": vehicle.registration_number,
            "license_number": license_no,
            "document_match": match_info["status"],
        },
        ip_address=request.client.host if request.client else None,
    )
    _notify_admins(
        db, "New Driver Registration",
        f"{driver.full_name} ({driver.city}) submitted registration for verification ({match_info['status']}).",
        "REGISTRATION", "DRIVER", driver.id,
    )
    result = _issue_session_tokens(db, user, request)
    result["document_match"] = match_info
    return result


@router.post("/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ident = payload.identifier.strip()
    user = db.query(User).filter((User.phone == ident) | (User.email == ident.lower())).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if user.account_status == AccountStatus.SUSPENDED.value:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your account has been suspended")
    return _issue_session_tokens(db, user, request)


@router.post("/refresh")
def refresh_tokens(payload: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    decoded = decode_token(payload.refresh_token)
    if not decoded or decoded.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    token_hash = hash_token(payload.refresh_token)
    session = db.query(UserSession).filter(UserSession.refresh_token_hash == token_hash).first()
    if not session or session.is_revoked:
        raise HTTPException(status_code=401, detail="Session expired or revoked")

    user = db.query(User).filter(User.id == session.user_id).first()
    if not user or user.account_status == AccountStatus.SUSPENDED.value:
        raise HTTPException(status_code=403, detail="Account unavailable")

    # Rotate refresh token (revoke old session token)
    session.is_revoked = True
    session.revoked_at = datetime.now(timezone.utc)
    db.flush()
    return _issue_session_tokens(db, user, request)


@router.post("/logout")
def logout(payload: RefreshRequest, db: Session = Depends(get_db)):
    token_hash = hash_token(payload.refresh_token)
    session = db.query(UserSession).filter(UserSession.refresh_token_hash == token_hash).first()
    if session:
        session.is_revoked = True
        session.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return {"message": "Logged out successfully"}


@router.get("/me")
def get_me(principal: CurrentPrincipal = Depends(get_current_principal)):
    return _serialize_principal(principal)


@router.post("/otp/send")
async def send_otp(payload: OtpSendRequest, db: Session = Depends(get_db)):
    target = payload.target.strip()
    if payload.channel.upper() == "PHONE":
        try:
            target = normalize_indian_phone(target)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    code = generate_otp_code(6)
    otp = OtpVerification(
        target=target,
        channel=payload.channel.upper(),
        purpose=payload.purpose.upper(),
        code_hash=hash_token(code),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
    )
    provider_result = {"sent": False, "provider": "NOT_CONFIGURED"}
    if payload.channel.upper() == "PHONE":
        provider_result = await send_otp_msg91(target, code)
    otp.provider = provider_result.get("provider", "NOT_CONFIGURED")
    db.add(otp)
    db.commit()
    return {
        "otp_id": otp.id,
        "provider": otp.provider,
        "sent": provider_result.get("sent", False),
        "message": provider_result.get("message", "OTP dispatched") if not provider_result.get("sent") else "OTP sent via MSG91",
    }


@router.post("/otp/verify")
def verify_otp(payload: OtpVerifyRequest, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    target = payload.target.strip()
    try:
        target_phone = normalize_indian_phone(target)
    except ValueError:
        target_phone = target
    otp = (
        db.query(OtpVerification)
        .filter(
            OtpVerification.target.in_([target, target_phone]),
            OtpVerification.purpose == payload.purpose.upper(),
            OtpVerification.verified_at.is_(None),
        )
        .order_by(OtpVerification.created_at.desc())
        .first()
    )
    if not otp:
        raise HTTPException(status_code=404, detail="No pending OTP found")
    expires = otp.expires_at if otp.expires_at.tzinfo else otp.expires_at.replace(tzinfo=timezone.utc)
    if expires < now:
        raise HTTPException(status_code=400, detail="OTP has expired")
    if otp.attempts >= otp.max_attempts:
        raise HTTPException(status_code=429, detail="Maximum OTP verification attempts exceeded")

    otp.attempts += 1
    if hash_token(payload.code.strip()) != otp.code_hash:
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid OTP code")

    otp.verified_at = now
    user = db.query(User).filter(
        (User.phone == payload.target.strip()) | (User.email == payload.target.strip().lower())
    ).first()
    if user:
        if otp.channel == "PHONE":
            user.is_phone_verified = True
        else:
            user.is_email_verified = True
    db.commit()
    return {"verified": True}


@router.post("/password/reset-request")
def password_reset_request(payload: PasswordResetRequest, db: Session = Depends(get_db)):
    ident = payload.identifier.strip()
    user = db.query(User).filter((User.phone == ident) | (User.email == ident.lower())).first()
    if user:
        raw_token = generate_secure_token(32)
        user.password_reset_token_hash = hash_token(raw_token)
        user.password_reset_expires_at = datetime.now(timezone.utc) + timedelta(hours=1)
        db.commit()
    # Always return generic message to prevent account enumeration
    return {"message": "If an account matches, a password reset instruction has been queued via configured channels."}


@router.post("/password/reset-confirm")
def password_reset_confirm(payload: PasswordResetConfirm, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    token_hash = hash_token(payload.token)
    user = db.query(User).filter(User.password_reset_token_hash == token_hash).first()
    if not user or not user.password_reset_expires_at:
        raise HTTPException(status_code=400, detail="Invalid or expired reset token")
    exp = user.password_reset_expires_at if user.password_reset_expires_at.tzinfo else user.password_reset_expires_at.replace(tzinfo=timezone.utc)
    if exp < now:
        raise HTTPException(status_code=400, detail="Reset token expired")
    user.password_hash = hash_password(payload.new_password)
    user.password_reset_token_hash = None
    user.password_reset_expires_at = None
    db.commit()
    return {"message": "Password reset successfully"}


@router.post("/device-tokens")
def register_device_token(
    payload: DeviceTokenRequest,
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    existing = db.query(DeviceToken).filter(DeviceToken.token == payload.token).first()
    if existing:
        existing.user_id = principal.user.id
        existing.platform = payload.platform
        existing.is_active = True
    else:
        db.add(DeviceToken(user_id=principal.user.id, token=payload.token, platform=payload.platform))
    db.commit()
    return {"saved": True}
