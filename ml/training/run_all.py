"""Execute all 5 VoltRoute AI ML training pipelines sequentially."""

from __future__ import annotations

import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ml.datasets.generate_datasets import generate_all
from ml.training import (
    train_battery_health_model,
    train_charging_model,
    train_energy_model,
    train_eta_model,
    train_soc_model,
)


def main():
    generate_all()
    train_energy_model.main()
    train_soc_model.main()
    train_eta_model.main()
    train_charging_model.main()
    train_battery_health_model.main()


if __name__ == "__main__":
    main()
