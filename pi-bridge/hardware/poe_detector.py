#!/usr/bin/env python3
"""
CableScope — PoE Detector
===========================

Detects and measures Power over Ethernet:
- IEEE 802.3af (Type 1) — 15.4W max, 44-57V
- IEEE 802.3at (Type 2, PoE+) — 30W max, 50-57V
- IEEE 802.3bt (Type 3/4, PoE++) — 60/90W max, 50-57V

Detection method:
1. Check digital POE_DETECT pin for presence of voltage
2. Read analog voltage via ADC (through voltage divider)
3. Measure voltage on each active pair
4. Classify based on voltage level and pair usage

Safety notes:
- PoE voltage (48-57V) is reduced to 0-3.3V via a 10kΩ:1kΩ voltage divider
- The detect pin uses an optocoupler for galvanic isolation
"""

import asyncio
import logging
import random
from .hal import HAL, HardwareMode, Pin, PAIRS

logger = logging.getLogger("cablescope.poe")

# PoE standards classification
POE_STANDARDS = [
    {"name": "802.3af", "type": "Type 1",            "min_v": 44, "max_v": 57, "max_w": 15.4, "class_w": 12.95, "pairs": 2},
    {"name": "802.3at", "type": "Type 2 (PoE+)",     "min_v": 50, "max_v": 57, "max_w": 30.0, "class_w": 25.5,  "pairs": 2},
    {"name": "802.3bt", "type": "Type 3 (PoE++)",    "min_v": 50, "max_v": 57, "max_w": 60.0, "class_w": 51.0,  "pairs": 4},
    {"name": "802.3bt", "type": "Type 4 (PoE++)",    "min_v": 50, "max_v": 57, "max_w": 90.0, "class_w": 71.3,  "pairs": 4},
]


class PoEDetector:
    """Detects and classifies PoE on cable under test."""

    def __init__(self, hal: HAL):
        self.hal = hal

    async def run_test(self) -> dict:
        """
        Perform PoE detection and measurement.
        
        Returns dict with:
        - detected: bool
        - standard: str (e.g., "802.3at")
        - type: str (e.g., "Type 2 (PoE+)")
        - voltage: float (measured DC voltage)
        - wattage: float (available power)
        - pairs: list of per-pair voltage readings
        - pse: dict with PSE info (if detectable)
        """
        if self.hal.mode == HardwareMode.SIMULATION:
            logger.info("Running PoE test in simulation mode")
            await asyncio.sleep(1.5)
            return self._simulate()

        logger.info("Running hardware PoE detection")

        # Step 1: Quick check — is PoE present at all?
        poe_present = self.hal.detect_poe_present()

        if not poe_present:
            logger.info("No PoE detected on cable")
            return {
                "verdict": "fail",
                "detected": False,
                "standard": "None",
                "type": "N/A",
                "voltage": 0,
                "wattage": 0,
                "pairs": [{"pair": p, "voltage": 0} for p in ["1-2", "3-6", "4-5", "7-8"]],
                "pse": {"manufacturer": "N/A", "model": "N/A"},
            }

        # Step 2: Measure voltage on each pair
        pair_voltages = await self._measure_pair_voltages()

        # Step 3: Determine primary voltage (highest reading)
        active_pairs = [p for p in pair_voltages if p["voltage"] > 10]
        if not active_pairs:
            return {
                "verdict": "fail",
                "detected": False,
                "standard": "None",
                "type": "N/A",
                "voltage": 0,
                "wattage": 0,
                "pairs": pair_voltages,
                "pse": {"manufacturer": "N/A", "model": "N/A"},
            }

        primary_voltage = max(p["voltage"] for p in active_pairs)
        num_active_pairs = len(active_pairs)

        # Step 4: Classify the PoE standard
        standard = self._classify(primary_voltage, num_active_pairs)

        return {
            "verdict": "pass",
            "detected": True,
            "standard": standard["name"],
            "type": standard["type"],
            "voltage": primary_voltage,
            "wattage": standard["class_w"],
            "pairs": pair_voltages,
            "pse": {"manufacturer": "Unknown", "model": "Detected PSE"},
        }

    async def _measure_pair_voltages(self) -> list:
        """
        Measure DC voltage on each of the 4 pairs.
        
        For PoE measurement, we read the voltage between:
        - Pair 1-2 (pins 1,2): Mode A data pair
        - Pair 3-6 (pins 3,6): Mode A data pair  
        - Pair 4-5 (pins 4,5): Mode B spare pair
        - Pair 7-8 (pins 7,8): Mode B spare pair
        
        Mode A PoE uses pins 1,2 and 3,6 (same as data).
        Mode B PoE uses pins 4,5 and 7,8 (spare pairs in 10/100).
        """
        pair_labels = ["1-2", "3-6", "4-5", "7-8"]
        pair_mux_channels = [
            (0, 1),  # Pins 1,2
            (2, 5),  # Pins 3,6
            (3, 4),  # Pins 4,5
            (6, 7),  # Pins 7,8
        ]

        results = []
        for i, (ch_a, ch_b) in enumerate(pair_mux_channels):
            # Select the pair on the MUX
            self.hal.set_mux_channel('A', ch_a)
            self.hal.set_mux_channel('B', ch_b)
            await asyncio.sleep(0.01)

            # Read voltage
            voltage = self.hal.read_poe_voltage()
            results.append({
                "pair": pair_labels[i],
                "voltage": voltage,
            })

        self.hal.disable_muxes()
        return results

    def _classify(self, voltage: float, num_active_pairs: int) -> dict:
        """Classify the PoE standard based on voltage and number of active pairs."""
        # 4-pair = PoE++ (Type 3 or 4)
        if num_active_pairs >= 4:
            if voltage >= 50:
                return POE_STANDARDS[3]  # Type 4 (90W)
            return POE_STANDARDS[2]  # Type 3 (60W)

        # 2-pair
        if voltage >= 50:
            return POE_STANDARDS[1]  # Type 2 / PoE+ (30W)

        return POE_STANDARDS[0]  # Type 1 / 802.3af (15.4W)

    def _simulate(self) -> dict:
        """Generate realistic mock PoE results."""
        if random.random() > 0.85:
            return {
                "verdict": "fail",
                "detected": False,
                "standard": "None",
                "type": "N/A",
                "voltage": 0,
                "wattage": 0,
                "pairs": [{"pair": p, "voltage": 0} for p in ["1-2", "3-6", "4-5", "7-8"]],
                "pse": {"manufacturer": "N/A", "model": "N/A"},
            }

        std = random.choice(POE_STANDARDS)
        voltage = round(48 + random.random() * 5, 1)

        pairs = [
            {"pair": "1-2", "voltage": round(voltage + random.random() * 0.5 - 0.25, 1)},
            {"pair": "3-6", "voltage": round(voltage + random.random() * 0.5 - 0.25, 1)},
            {"pair": "4-5", "voltage": round(voltage + random.random() * 0.5 - 0.25, 1) if std["pairs"] == 4 else 0},
            {"pair": "7-8", "voltage": round(voltage + random.random() * 0.5 - 0.25, 1) if std["pairs"] == 4 else 0},
        ]

        return {
            "verdict": "pass",
            "detected": True,
            "standard": std["name"],
            "type": std["type"],
            "voltage": voltage,
            "wattage": std["class_w"],
            "pairs": pairs,
            "pse": {
                "manufacturer": random.choice(["Cisco", "Juniper", "Ubiquiti", "Aruba", "TP-Link"]),
                "model": "Managed PoE Switch",
            },
        }
