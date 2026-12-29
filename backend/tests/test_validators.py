import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.validators import (
    check_license_vehicle_match,
    normalize_driving_license,
    normalize_indian_phone,
    normalize_vehicle_reg,
)


def test_normalize_indian_phone():
    assert normalize_indian_phone("+91 98490 00001") == "9849000001"
    assert normalize_indian_phone("09849000001") == "9849000001"
    assert normalize_indian_phone("9849000001") == "9849000001"
    with pytest.raises(ValueError):
        normalize_indian_phone("1234567890")
    with pytest.raises(ValueError):
        normalize_indian_phone("98490")


def test_normalize_vehicle_reg():
    assert normalize_vehicle_reg("ts 09 ab 1234") == "TS09AB1234"
    assert normalize_vehicle_reg("TG-09-AB-1234") == "TG09AB1234"
    assert normalize_vehicle_reg("22 BH 1234 AA") == "22BH1234AA"
    with pytest.raises(ValueError):
        normalize_vehicle_reg("ZZ99AB1234")
    with pytest.raises(ValueError):
        normalize_vehicle_reg("INVALID")


def test_normalize_driving_license():
    assert normalize_driving_license("TS-09-2020-0012345") == "TS0920200012345"
    assert normalize_driving_license("tg0920200012345") == "TG0920200012345"
    with pytest.raises(ValueError):
        normalize_driving_license("12345")
    with pytest.raises(ValueError):
        normalize_driving_license("ZZ0920200012345")


def test_license_vehicle_match():
    exact = check_license_vehicle_match("TS0920200012345", "TS09AB1234")
    assert exact["matched"] is True
    assert exact["rto_matched"] is True
    assert exact["status"] == "STATE_AND_RTO_MATCH"

    ts_tg = check_license_vehicle_match("TS0920200012345", "TG09AB1234")
    assert ts_tg["matched"] is True
    assert ts_tg["state_matched"] is True

    diff_rto = check_license_vehicle_match("TS0920200012345", "TS07CD5678")
    assert diff_rto["matched"] is True
    assert diff_rto["rto_matched"] is False
    assert diff_rto["status"] == "STATE_MATCH"

    mismatch = check_license_vehicle_match("MH1220200012345", "TS09AB1234")
    assert mismatch["matched"] is False
    assert mismatch["status"] == "STATE_MISMATCH"
