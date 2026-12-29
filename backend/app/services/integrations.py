import os
import re
import uuid
from pathlib import Path
from typing import Any, Optional

import httpx

from app.core.config import settings
from app.core.security import verify_hmac_sha256


class IntegrationNotConfiguredError(RuntimeError):
    pass


# --- Google Maps Platform (Places New, Geocoding, Routes API) ---

async def google_places_autocomplete(query: str, lat: Optional[float] = None, lng: Optional[float] = None) -> dict:
    if not settings.GOOGLE_MAPS_API_KEY:
        raise IntegrationNotConfiguredError(
            "GOOGLE_MAPS_API_KEY is not configured. Add a valid Google Maps Platform API key in .env."
        )
    url = "https://places.googleapis.com/v1/places:autocomplete"
    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": settings.GOOGLE_MAPS_API_KEY,
    }
    body: dict[str, Any] = {
        "input": query,
        "includedRegionCodes": ["in"],
    }
    if lat is not None and lng is not None:
        body["locationBias"] = {
            "circle": {
                "center": {"latitude": lat, "longitude": lng},
                "radius": 25000.0,
            }
        }
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(url, headers=headers, json=body)
        resp.raise_for_status()
        return resp.json()


async def google_place_details(place_id: str) -> dict:
    if not settings.GOOGLE_MAPS_API_KEY:
        raise IntegrationNotConfiguredError("GOOGLE_MAPS_API_KEY is not configured.")
    url = f"https://places.googleapis.com/v1/places/{place_id}"
    headers = {
        "X-Goog-Api-Key": settings.GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "id,formattedAddress,addressComponents,location,displayName",
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(url, headers=headers)
        resp.raise_for_status()
        return resp.json()


async def google_geocode(address: Optional[str] = None, lat: Optional[float] = None, lng: Optional[float] = None) -> dict:
    if not settings.GOOGLE_MAPS_API_KEY:
        raise IntegrationNotConfiguredError("GOOGLE_MAPS_API_KEY is not configured.")
    params: dict[str, str] = {"key": settings.GOOGLE_MAPS_API_KEY}
    if address:
        params["address"] = address
    elif lat is not None and lng is not None:
        params["latlng"] = f"{lat},{lng}"
    else:
        raise ValueError("Provide either address or lat/lng")
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get("https://maps.googleapis.com/maps/api/geocode/json", params=params)
        resp.raise_for_status()
        return resp.json()


async def google_compute_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> dict:
    api_key = settings.GOOGLE_ROUTES_API_KEY or settings.GOOGLE_MAPS_API_KEY
    if not api_key:
        raise IntegrationNotConfiguredError("GOOGLE_ROUTES_API_KEY / GOOGLE_MAPS_API_KEY is not configured.")
    url = "https://routes.googleapis.com/directions/v2:computeRoutes"
    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": api_key,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
    }
    body = {
        "origin": {"location": {"latLng": {"latitude": origin_lat, "longitude": origin_lng}}},
        "destination": {"location": {"latLng": {"latitude": dest_lat, "longitude": dest_lng}}},
        "travelMode": "TWO_WHEELER",
        "routingPreference": "TRAFFIC_AWARE",
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(url, headers=headers, json=body)
        resp.raise_for_status()
        return resp.json()


# --- MSG91 OTP ---

async def send_otp_msg91(phone: str, otp_code: str) -> dict:
    if not (settings.MSG91_AUTH_KEY and settings.MSG91_OTP_TEMPLATE_ID):
        return {
            "sent": False,
            "provider": "NOT_CONFIGURED",
            "message": "MSG91 credentials are not configured. Set MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID in .env.",
        }
    clean_phone = re.sub(r"\D", "", phone)
    if len(clean_phone) == 10:
        clean_phone = f"91{clean_phone}"
    url = "https://control.msg91.com/api/v5/otp"
    headers = {"authkey": settings.MSG91_AUTH_KEY, "Content-Type": "application/json"}
    params = {
        "template_id": settings.MSG91_OTP_TEMPLATE_ID,
        "mobile": clean_phone,
        "otp": otp_code,
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(url, headers=headers, params=params)
        resp.raise_for_status()
        return {"sent": True, "provider": "MSG91", "response": resp.json()}


# --- Razorpay ---

def _get_razorpay_client():
    if not (settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET):
        raise IntegrationNotConfiguredError(
            "Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env."
        )
    import razorpay
    return razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))


def create_razorpay_order(amount_inr: float, receipt: str, notes: Optional[dict] = None) -> dict:
    client = _get_razorpay_client()
    return client.order.create(
        {
            "amount": int(round(amount_inr * 100)),
            "currency": "INR",
            "receipt": receipt[:40],
            "notes": notes or {},
        }
    )


def verify_razorpay_payment_signature(order_id: str, payment_id: str, signature: str) -> bool:
    if not settings.RAZORPAY_KEY_SECRET:
        raise IntegrationNotConfiguredError("RAZORPAY_KEY_SECRET is not configured.")
    body = f"{order_id}|{payment_id}".encode("utf-8")
    return verify_hmac_sha256(body, signature, settings.RAZORPAY_KEY_SECRET)


def verify_razorpay_webhook_signature(raw_body: bytes, signature: str) -> bool:
    if not settings.RAZORPAY_WEBHOOK_SECRET:
        raise IntegrationNotConfiguredError("RAZORPAY_WEBHOOK_SECRET is not configured.")
    return verify_hmac_sha256(raw_body, signature, settings.RAZORPAY_WEBHOOK_SECRET)


# --- AWS S3 Document Storage (with safe local disk fallback when S3 isn't configured) ---

ALLOWED_UPLOAD_CONTENT_TYPES = {
    "image/jpeg", "image/png", "image/webp", "application/pdf",
}


def store_document_bytes(
    *,
    owner_type: str,
    owner_id: str,
    original_filename: str,
    content_type: str,
    data: bytes,
) -> tuple[str, str]:
    """Store uploaded bytes in AWS S3 if configured, otherwise in local secure upload dir."""
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if len(data) > max_bytes:
        raise ValueError(f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB")
    if content_type not in ALLOWED_UPLOAD_CONTENT_TYPES:
        raise ValueError("Unsupported file type. Allowed: JPEG, PNG, WebP, PDF.")

    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", os.path.basename(original_filename))[:100]
    key = f"{owner_type.lower()}/{owner_id}/{uuid.uuid4().hex}_{safe_name}"

    if settings.AWS_S3_BUCKET and settings.AWS_ACCESS_KEY_ID and settings.AWS_SECRET_ACCESS_KEY:
        import boto3
        s3 = boto3.client(
            "s3",
            region_name=settings.AWS_REGION,
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
        )
        s3.put_object(
            Bucket=settings.AWS_S3_BUCKET,
            Key=key,
            Body=data,
            ContentType=content_type,
        )
        return "S3", key

    base_dir = Path(settings.LOCAL_UPLOAD_DIR).resolve()
    target = (base_dir / key).resolve()
    if not str(target).startswith(str(base_dir)):
        raise ValueError("Invalid upload path")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return "LOCAL", key


def get_document_download_url(storage_backend: str, storage_key: str) -> Optional[str]:
    if storage_backend == "S3" and settings.AWS_S3_BUCKET and settings.AWS_ACCESS_KEY_ID:
        import boto3
        s3 = boto3.client(
            "s3",
            region_name=settings.AWS_REGION,
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
        )
        return s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": settings.AWS_S3_BUCKET, "Key": storage_key},
            ExpiresIn=settings.AWS_S3_PRESIGNED_EXPIRE_SECONDS,
        )
    return None


# --- AWS SES Email ---

def send_email_ses(to_email: str, subject: str, body_text: str) -> dict:
    if not (settings.AWS_SES_SENDER_EMAIL and settings.AWS_ACCESS_KEY_ID and settings.AWS_SECRET_ACCESS_KEY):
        return {"sent": False, "provider": "NOT_CONFIGURED"}
    import boto3
    ses = boto3.client(
        "ses",
        region_name=settings.AWS_REGION,
        aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
        aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
    )
    resp = ses.send_email(
        Source=settings.AWS_SES_SENDER_EMAIL,
        Destination={"ToAddresses": [to_email]},
        Message={
            "Subject": {"Data": subject, "Charset": "UTF-8"},
            "Body": {"Text": {"Data": body_text, "Charset": "UTF-8"}},
        },
    )
    return {"sent": True, "provider": "AWS_SES", "message_id": resp.get("MessageId")}


# --- Firebase Cloud Messaging ---

def send_fcm_push(device_tokens: list[str], title: str, body: str, data: Optional[dict] = None) -> dict:
    if not settings.FIREBASE_CREDENTIALS_PATH or not device_tokens:
        return {"sent": False, "provider": "NOT_CONFIGURED" if not settings.FIREBASE_CREDENTIALS_PATH else "NO_TOKENS"}
    import firebase_admin
    from firebase_admin import credentials, messaging

    if not firebase_admin._apps:
        cred = credentials.Certificate(settings.FIREBASE_CREDENTIALS_PATH)
        firebase_admin.initialize_app(cred)
    msg = messaging.MulticastMessage(
        notification=messaging.Notification(title=title, body=body),
        data={k: str(v) for k, v in (data or {}).items()},
        tokens=device_tokens,
    )
    resp = messaging.send_each_for_multicast(msg)
    return {"sent": True, "success_count": resp.success_count, "failure_count": resp.failure_count}
