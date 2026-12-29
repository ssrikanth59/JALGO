import re
from typing import Tuple

# Telangana transitioned RTO code from TS -> TG in 2024; treat them as equivalent.
STATE_EQUIVALENTS = {
    "TG": "TS",
    "TS": "TS",
}

VALID_INDIAN_STATE_CODES = {
    "AN", "AP", "AR", "AS", "BR", "CG", "CH", "DD", "DL", "DN",
    "GA", "GJ", "HP", "HR", "JH", "JK", "KA", "KL", "LA", "LD",
    "MH", "ML", "MN", "MP", "MZ", "NL", "OD", "OR", "PB", "PY",
    "RJ", "SK", "TG", "TN", "TR", "TS", "UK", "UP", "WB",
}

PHONE_RE = re.compile(r"^[6-9]\d{9}$")
VEHICLE_REG_RE = re.compile(r"^([A-Z]{2})(\d{1,2})[A-Z]{0,3}\d{4}$")
VEHICLE_BH_RE = re.compile(r"^\d{2}BH\d{4}[A-Z]{1,2}$")
DRIVING_LICENSE_RE = re.compile(r"^([A-Z]{2})(\d{2})(?:19|20)\d{2}\d{7}$")
DRIVING_LICENSE_ALT_RE = re.compile(r"^([A-Z]{2})(\d{2})[A-Z0-9]{9,13}$")


def normalize_indian_phone(raw: str) -> str:
    digits = re.sub(r"\D+", "", (raw or "").strip())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if not PHONE_RE.match(digits):
        raise ValueError("Enter a valid 10-digit Indian mobile number (starting with 6-9).")
    return digits


def normalize_vehicle_reg(raw: str) -> str:
    cleaned = re.sub(r"[\s\-_/]+", "", (raw or "").strip().upper())
    if VEHICLE_BH_RE.match(cleaned):
        return cleaned
    match = VEHICLE_REG_RE.match(cleaned)
    if not match:
        raise ValueError(
            "Invalid vehicle registration number format. Example: TS09AB1234 or TG09AB1234."
        )
    state_code = match.group(1)
    if state_code not in VALID_INDIAN_STATE_CODES:
        raise ValueError(f"Unknown Indian state RTO code '{state_code}' in vehicle registration number.")
    return cleaned


def normalize_driving_license(raw: str) -> str:
    cleaned = re.sub(r"[\s\-_/]+", "", (raw or "").strip().upper())
    match = DRIVING_LICENSE_RE.match(cleaned) or DRIVING_LICENSE_ALT_RE.match(cleaned)
    if not match:
        raise ValueError(
            "Invalid driving licence number format. Example: TS0920200012345."
        )
    state_code = match.group(1)
    if state_code not in VALID_INDIAN_STATE_CODES:
        raise ValueError(f"Unknown Indian state code '{state_code}' in driving licence number.")
    return cleaned


def _canonical_state(code: str) -> str:
    return STATE_EQUIVALENTS.get(code, code)


def extract_state_rto(code: str) -> Tuple[str, str]:
    cleaned = re.sub(r"[\s\-_/]+", "", (code or "").strip().upper())
    if VEHICLE_BH_RE.match(cleaned):
        return ("BH", "00")
    if len(cleaned) >= 4 and cleaned[:2].isalpha() and cleaned[2:4].isdigit():
        return (cleaned[:2], cleaned[2:4])
    if len(cleaned) >= 3 and cleaned[:2].isalpha() and cleaned[2].isdigit():
        return (cleaned[:2], f"0{cleaned[2]}")
    return ("", "")


def check_license_vehicle_match(license_number: str | None, vehicle_reg: str | None) -> dict:
    if not license_number or not vehicle_reg:
        return {
            "matched": False,
            "state_matched": False,
            "rto_matched": False,
            "dl_state": "",
            "vehicle_state": "",
            "status": "INCOMPLETE",
            "message": "Both driving licence number and vehicle registration number are required.",
        }

    dl_state, dl_rto = extract_state_rto(license_number)
    veh_state, veh_rto = extract_state_rto(vehicle_reg)

    if veh_state == "BH":
        return {
            "matched": True,
            "state_matched": True,
            "rto_matched": True,
            "dl_state": dl_state,
            "vehicle_state": "BH",
            "status": "VERIFIED_FORMAT",
            "message": "Valid Indian DL paired with Bharat (BH) series vehicle registration.",
        }

    state_matched = bool(dl_state and veh_state and _canonical_state(dl_state) == _canonical_state(veh_state))
    rto_matched = state_matched and bool(dl_rto and veh_rto and dl_rto == veh_rto)

    if not state_matched:
        return {
            "matched": False,
            "state_matched": False,
            "rto_matched": False,
            "dl_state": dl_state,
            "vehicle_state": veh_state,
            "status": "STATE_MISMATCH",
            "message": (
                f"Driving licence state ({dl_state or 'unknown'}) does not match "
                f"vehicle registration state ({veh_state or 'unknown'})."
            ),
        }

    return {
        "matched": True,
        "state_matched": True,
        "rto_matched": rto_matched,
        "dl_state": dl_state,
        "vehicle_state": veh_state,
        "status": "STATE_AND_RTO_MATCH" if rto_matched else "STATE_MATCH",
        "message": (
            f"Driving licence and vehicle registration match ({dl_state}{dl_rto})."
            if rto_matched
            else f"Driving licence and vehicle registration state match ({dl_state}); different RTO ({dl_rto} vs {veh_rto})."
        ),
    }
