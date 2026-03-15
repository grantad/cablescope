#!/usr/bin/env python3
"""
CableScope — Cable Test Engine
================================

Uses the HAL to perform real cable tests:
- Continuity: inject current through each wire, measure if it reaches far end
- Wire Map: test all 8×8 pin combinations to detect miswires, shorts, splits
- TDR Length: send a pulse, measure reflection time → calculate distance
- Impedance: measure characteristic impedance from TDR pulse amplitude

The relay matrix approach:
  Near-end MUX (A) selects which pin to drive current INTO
  Far-end MUX (B) selects which pin to measure current OUT OF
  By iterating all combinations, we build a complete wire map.
"""

import time
import logging
import asyncio
from .hal import HAL, HardwareMode, Pin, PAIRS, VELOCITY_FACTORS, MUX_CHANNEL_MAP

logger = logging.getLogger("cablescope.cable")

# Speed of light in meters/second
SPEED_OF_LIGHT = 299_792_458

# T568B standard: pin → pair mapping
T568B_MAP = {1: 2, 2: 2, 3: 3, 4: 1, 5: 1, 6: 3, 7: 4, 8: 4}

# Expected cross-pin connections (T568B straight-through)
EXPECTED_MAP = {1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8}


class CableTester:
    """High-level cable test engine using the HAL."""

    def __init__(self, hal: HAL):
        self.hal = hal

    async def run_full_test(self, cable_type: str = "cat6") -> dict:
        """
        Execute a complete cable test suite:
        1. Wire map (continuity + miswire detection)
        2. TDR length measurement
        3. Impedance measurement
        """
        if self.hal.mode == HardwareMode.SIMULATION:
            logger.info("Running cable test in simulation mode")
            await asyncio.sleep(1.5)
            return self._simulate_full_test(cable_type)

        logger.info(f"Running hardware cable test for {cable_type}")

        # Step 1: Wire map — test all 64 pin combinations
        wire_map = await self._measure_wire_map()

        # Step 2: TDR length — measure on each pair
        lengths = await self._measure_lengths(cable_type)

        # Step 3: Impedance
        impedance = await self._measure_impedance()

        # Step 4: Analyze results
        pairs = self._analyze_pairs(wire_map, lengths, cable_type)

        all_pass = all(p["status"] == "ok" for p in pairs)

        return {
            "verdict": "pass" if all_pass else "fail",
            "cableGrade": cable_type.upper(),
            "length": max(p["length"] for p in pairs) if pairs else 0,
            "impedance": impedance,
            "pairs": pairs,
        }

    # ─── Hardware Measurement Methods ────────────────────────────────────

    async def _measure_wire_map(self) -> dict:
        """
        Test all 64 pin combinations (8 near × 8 far) to build a wire map.
        Returns: dict mapping near_pin → far_pin where continuity was detected.

        Algorithm:
        1. Select pin N on MUX A (near end)
        2. Enable measurement current through pin N
        3. Sweep MUX B (far end) across all 8 pins
        4. For each far pin, read ADC resistance
        5. If resistance < threshold → continuity detected
        6. Record which far pin(s) connect to each near pin
        """
        wire_map = {}  # near_pin → list of far_pins with continuity
        CONTINUITY_THRESHOLD = 50.0  # Ohms — below this = connected

        for near_ch in range(8):
            near_pin = MUX_CHANNEL_MAP[near_ch]
            connections = []

            # Select near-end pin
            self.hal.set_mux_channel('A', near_ch)
            await asyncio.sleep(0.005)  # Settling time

            for far_ch in range(8):
                far_pin = MUX_CHANNEL_MAP[far_ch]

                # Select far-end pin
                self.hal.set_mux_channel('B', far_ch)
                await asyncio.sleep(0.002)

                # Measure resistance
                resistance = self.hal.read_resistance()

                if resistance < CONTINUITY_THRESHOLD:
                    connections.append({
                        "pin": far_pin,
                        "resistance": resistance,
                    })

                logger.debug(f"Pin {near_pin}→{far_pin}: {resistance}Ω")

            wire_map[near_pin] = connections

        self.hal.disable_muxes()
        return wire_map

    async def _measure_lengths(self, cable_type: str) -> dict:
        """
        Measure cable length on each pair using TDR.
        
        Algorithm:
        1. Select one wire of the pair on MUX A
        2. Send a TDR pulse
        3. Measure round-trip time
        4. Distance = (time × velocity_factor × c) / 2
        """
        velocity = VELOCITY_FACTORS.get(cable_type, 0.70)
        pair_lengths = {}

        for pair_num, pair_info in PAIRS.items():
            # Select first wire of the pair
            ch = pair_info["mux_channels"][0]
            self.hal.set_mux_channel('A', ch)
            await asyncio.sleep(0.005)

            # Average multiple TDR pulses for accuracy
            times = []
            for _ in range(10):
                ns = self.hal.send_tdr_pulse()
                if ns > 0:
                    times.append(ns)
                await asyncio.sleep(0.001)

            if times:
                avg_ns = sum(times) / len(times)
                # Distance = (round_trip_time / 2) × velocity × speed_of_light
                distance_m = (avg_ns / 1e9 / 2) * velocity * SPEED_OF_LIGHT
                distance_ft = round(distance_m * 3.28084)
                pair_lengths[pair_num] = distance_ft
            else:
                pair_lengths[pair_num] = 0  # No reflection = open end or too long

        self.hal.disable_muxes()
        return pair_lengths

    async def _measure_impedance(self) -> int:
        """
        Measure characteristic impedance from TDR reflection amplitude.
        
        For Cat cables, expected impedance is 100Ω ±15Ω.
        The reflection coefficient ρ = (Zl - Z0) / (Zl + Z0)
        where Zl is the load impedance and Z0 is the cable impedance.
        """
        # Read TDR return channel ADC
        v_incident = self.hal.adc_vref * 0.5  # Our pulse voltage (known)
        v_reflected = self.hal.read_adc_voltage(Pin.ADC_CH_TDR_RETURN)

        if v_incident <= 0:
            return 100  # Default

        rho = v_reflected / v_incident
        # For an open-circuit termination, rho ≈ 1
        # For a matched termination, rho ≈ 0
        # Z_cable = Z_source × (1 - rho) / (1 + rho) for this simplified model
        z_source = 50  # Our source impedance
        if abs(1 + rho) > 0.01:
            z_cable = z_source * abs((1 - rho) / (1 + rho))
            return round(z_cable)
        return 100

    # ─── Analysis ────────────────────────────────────────────────────────

    def _analyze_pairs(self, wire_map: dict, lengths: dict, cable_type: str) -> list:
        """
        Analyze the raw wire map and length data to produce per-pair results.
        Detects: open, short, miswire, split pair.
        """
        pairs = []

        for pair_num, pair_info in PAIRS.items():
            pin_a, pin_b = pair_info["pins"]
            mux_a, mux_b = pair_info["mux_channels"]
            length = lengths.get(pair_num, 0)

            # Check continuity from near-pin to expected far-pin
            conns_a = wire_map.get(pin_a, [])
            conns_b = wire_map.get(pin_b, [])

            # Pin A should connect to Pin A on far end (straight-through)
            a_to_far = [c for c in conns_a if c["pin"] == EXPECTED_MAP[pin_a]]
            b_to_far = [c for c in conns_b if c["pin"] == EXPECTED_MAP[pin_b]]

            # Check for faults
            fault = ""
            status = "ok"

            if not a_to_far and not b_to_far:
                # No continuity on either wire
                status = "fault"
                fault = "open"
            elif not a_to_far or not b_to_far:
                # One wire open
                status = "fault"
                fault = "open"
            elif len(conns_a) > 1 or len(conns_b) > 1:
                # Multiple connections = short between pins
                extra_a = [c for c in conns_a if c["pin"] != EXPECTED_MAP[pin_a]]
                extra_b = [c for c in conns_b if c["pin"] != EXPECTED_MAP[pin_b]]

                if extra_a or extra_b:
                    # Check if it's a miswire or a short
                    crossed = [c for c in conns_a if c["pin"] == EXPECTED_MAP[pin_b]]
                    if crossed:
                        status = "fault"
                        fault = "miswire"
                    else:
                        status = "fault"
                        fault = "short"
            else:
                # Check for split pair (correct pins but wrong pairing)
                # Split pair: physically splits a twisted pair across two cable pairs
                # Detection requires near-end crosstalk measurement (simplified here)
                resistance_a = a_to_far[0]["resistance"] if a_to_far else float('inf')
                resistance_b = b_to_far[0]["resistance"] if b_to_far else float('inf')

                # Unusually high resistance difference between pair wires
                # can indicate split pair
                if abs(resistance_a - resistance_b) > 15:
                    status = "fault"
                    fault = "split pair"

            avg_resistance = "∞"
            if status == "ok" and a_to_far and b_to_far:
                r_a = a_to_far[0]["resistance"]
                r_b = b_to_far[0]["resistance"]
                avg_resistance = round((r_a + r_b) / 2, 1)

            pairs.append({
                "pair": pair_num,
                "pins": pair_info["pins"],
                "status": status,
                "fault": fault,
                "resistance": avg_resistance,
                "length": length if status == "ok" else 0,
            })

        return pairs

    # ─── Simulation ──────────────────────────────────────────────────────

    def _simulate_full_test(self, cable_type: str) -> dict:
        """Generate realistic mock results for demo mode."""
        import random

        length = random.randint(50, 250)
        should_pass = random.random() > 0.25
        pairs = []

        for pair_num in range(1, 5):
            pins = PAIRS[pair_num]["pins"]
            ok = should_pass or random.random() > 0.4
            faults = ["open", "short", "miswire", "split pair"]

            pairs.append({
                "pair": pair_num,
                "pins": pins,
                "status": "ok" if ok else "fault",
                "fault": "" if ok else random.choice(faults),
                "resistance": round(2 + random.random() * 6, 1) if ok else "∞",
                "length": length + random.randint(-1, 1) if ok else 0,
            })

        return {
            "verdict": "pass" if all(p["status"] == "ok" for p in pairs) else "fail",
            "cableGrade": cable_type.upper(),
            "length": length,
            "impedance": round(95 + random.random() * 10),
            "pairs": pairs,
        }
