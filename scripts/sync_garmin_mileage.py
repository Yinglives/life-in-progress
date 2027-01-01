#!/usr/bin/env python3
"""Sync only annual running distance from Garmin Connect into the site goal.

The Garmin API key is supplied via GARMIN_PERSONAL_API_KEY (GitHub Actions
Secret). Never print it or write activity-level data into the repository.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

from garmin_personal_api import GarminPersonalApiClient, PersonalApiAuthenticator

ROOT = Path(__file__).resolve().parents[1]
SITE_DATA = ROOT / "src" / "data" / "site.json"
METERS_PER_MILE = Decimal("1609.344")
PAGE_SIZE = 100


def activity_rows(payload: Any) -> list[dict[str, Any]]:
    """Normalize the activity-list response without assuming extra fields."""
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]

    if isinstance(payload, dict):
        for key in ("activities", "results", "activityList", "items"):
            value = payload.get(key)
            if isinstance(value, list):
                return [item for item in value if isinstance(item, dict)]

    raise RuntimeError(
        "Garmin returned an unexpected activity-list response; "
        "no mileage was written."
    )


def distance_in_meters(activity: dict[str, Any]) -> Decimal | None:
    """Read the distance field from a Garmin summarized activity."""
    candidates: list[Any] = [
        activity.get("distance"),
        activity.get("activityDistance"),
        activity.get("distanceInMeters"),
    ]

    summary = activity.get("summaryDTO")
    if isinstance(summary, dict):
        candidates.extend(
            [
                summary.get("distance"),
                summary.get("activityDistance"),
                summary.get("distanceInMeters"),
            ]
        )

    for value in candidates:
        if value is None or isinstance(value, bool):
            continue
        try:
            distance = Decimal(str(value))
        except (InvalidOperation, ValueError):
            continue
        if distance.is_finite() and distance >= 0:
            return distance

    return None


def fetch_annual_running_meters(api_key: str, year: int) -> tuple[Decimal, int, int]:
    """Return (meters, activities_counted, activities_without_distance)."""
    start_date = date(year, 1, 1)
    end_date = date(year, 12, 31)

    with PersonalApiAuthenticator() as authenticator:
        token = authenticator.obtain_token(api_key)

    total_meters = Decimal("0")
    counted = 0
    missing_distance = 0
    offset = 0

    with GarminPersonalApiClient(token.access_token) as client:
        while True:
            payload = client.search_activities(
                start=offset,
                limit=PAGE_SIZE,
                start_date=start_date,
                end_date=end_date,
                activity_type="running",
            )
            rows = activity_rows(payload)

            for activity in rows:
                distance = distance_in_meters(activity)
                if distance is None:
                    missing_distance += 1
                    continue
                total_meters += distance
                counted += 1

            if len(rows) < PAGE_SIZE:
                break
            offset += len(rows)

    return total_meters, counted, missing_distance


def main() -> int:
    api_key = os.environ.get("GARMIN_PERSONAL_API_KEY", "").strip()
    if not api_key:
        print(
            "Missing GARMIN_PERSONAL_API_KEY. Add it under GitHub "
            "Settings → Secrets and variables → Actions.",
            file=sys.stderr,
        )
        return 2

    if not SITE_DATA.exists():
        print(f"Site data file not found: {SITE_DATA}", file=sys.stderr)
        return 2

    site = json.loads(SITE_DATA.read_text(encoding="utf-8"))
    year = int(site["year"])
    goals = site.get("goals", [])
    running_goal = next(
        (goal for goal in goals if str(goal.get("title", "")).strip().lower() == "running"),
        None,
    )
    if running_goal is None:
        print("Could not find the Running goal in src/data/site.json.", file=sys.stderr)
        return 2

    total_meters, counted, missing_distance = fetch_annual_running_meters(api_key, year)
    total_miles = total_meters / METERS_PER_MILE

    # Keep two decimal places so the homepage progress is precise but readable.
    new_value = float(total_miles.quantize(Decimal("0.01")))
    old_value = running_goal.get("current")

    running_goal["current"] = new_value
    SITE_DATA.write_text(
        json.dumps(site, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    print(
        f"Garmin sync complete for {year}: {counted} running activities, "
        f"{new_value:.2f} miles. Activities without distance: {missing_distance}. "
        f"Previous site value: {old_value}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
