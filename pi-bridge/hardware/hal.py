#!/usr/bin/env python3
"""
CableScope Hardware Abstraction Layer (HAL)
============================================

Provides a unified interface to all hardware subsystems:
- Relay Matrix: 8x8 crosspoint switch for wire pair testing
- ADC: Analog-to-digital converter for resistance/voltage measurement
- TDR: Time-Domain Reflectometer for cable length measurement
- PoE Detector: IEEE 802.3af/at/bt power detection

When running on a Raspberry Pi with hardware connected, uses real GPIO/SPI.
On any other system, falls back to simulation mode automatically.

Hardware Bill of Materials (BOM):
---------------------------------
1. Raspberry Pi 4 Model B (2GB+ RAM)
2. MCP3008 8-channel 10-bit ADC (SPI) — resistance & voltage measurement
3. 74HC4051 8:1 analog multiplexer ×2 — relay matrix for pair selection
4. CD4066 quad bilateral switch ×2  — signal routing for TDR
5. Voltage divider network (10kΩ + 1kΩ) — scale 48V PoE down to 3.3V safe
6. 100Ω precision reference resistor  — ADC calibration
7. TDR pulse circuit: 74HC14 Schmitt trigger + 50Ω series resistor
8. RJ45 breakout board — connects cable under test
"""

import time
import logging
from enum import IntEnum

logger = logging.getLogger("cablescope.hal")


# ─── Pin Definitions ─────────────────────────────────────────────────────────
# (BCM numbering)

class Pin(IntEnum):
    """GPIO pin assignments for the CableScope hardware."""
    # MCP3008 ADC (SPI0)
    ADC_CLK  = 11   # SPI0_SCLK
    ADC_MISO = 9    # SPI0_MISO
    ADC_MOSI = 10   # SPI0_MOSI
    ADC_CS   = 8    # SPI0_CE0

    # 74HC4051 Multiplexer A (Near-end pair selection)
    MUX_A_S0 = 17
    MUX_A_S1 = 27
    MUX_A_S2 = 22

    # 74HC4051 Multiplexer B (Far-end pair selection)
    MUX_B_S0 = 5
    MUX_B_S1 = 6
    MUX_B_S2 = 13

    # MUX enable (active low)
    MUX_A_EN = 23
    MUX_B_EN = 24

    # TDR pulse
    TDR_PULSE_OUT = 25   # Trigger pin for TDR pulse
    TDR_ECHO_IN   = 12   # Return signal (via comparator)

    # PoE detection
    POE_DETECT    = 16   # Digital: high if PoE voltage present
    POE_VOLTAGE   = 0    # ADC channel 0: PoE voltage (via divider)

    # ADC channel assignments
    ADC_CH_POE_V      = 0  # PoE voltage measurement
    ADC_CH_RESISTANCE  = 1  # Wire resistance measurement
    ADC_CH_IMPEDANCE   = 2  # Characteristic impedance
    ADC_CH_TDR_RETURN  = 3  # TDR reflected pulse amplitude
    ADC_CH_CALIBRATION = 7  # Reference resistor channel


# ─── Wire Pair Mapping ───────────────────────────────────────────────────────

# T568B pin-to-pair mapping
# MUX channel → RJ45 pin
MUX_CHANNEL_MAP = {
    0: 1,  # Pin 1 (W/Orange)
    1: 2,  # Pin 2 (Orange)
    2: 3,  # Pin 3 (W/Green)
    3: 4,  # Pin 4 (Blue)
    4: 5,  # Pin 5 (W/Blue)
    5: 6,  # Pin 6 (Green)
    6: 7,  # Pin 7 (W/Brown)
    7: 8,  # Pin 8 (Brown)
}

# Pair definitions (T568B)
PAIRS = {
    1: {"pins": [4, 5], "label": "Blue",   "mux_channels": [3, 4]},
    2: {"pins": [1, 2], "label": "Orange", "mux_channels": [0, 1]},
    3: {"pins": [3, 6], "label": "Green",  "mux_channels": [2, 5]},
    4: {"pins": [7, 8], "label": "Brown",  "mux_channels": [6, 7]},
}

# Cable velocity factors for TDR (fraction of speed of light)
VELOCITY_FACTORS = {
    "cat5e": 0.64,
    "cat6":  0.70,
    "cat6a": 0.72,
    "cat7":  0.77,
    "coax":  0.82,
}

# Maximum cable lengths per spec (feet)
MAX_LENGTHS = {
    "cat5e": 328,  # 100m
    "cat6":  328,
    "cat6a": 328,
    "cat7":  328,
    "coax":  500,
}


class HardwareMode:
    REAL = "hardware"
    SIMULATION = "simulation"


class HAL:
    """
    Hardware Abstraction Layer — the single entry point for all hardware I/O.
    Auto-detects whether real hardware is present and falls back to simulation.
    """

    def __init__(self):
        self.mode = HardwareMode.SIMULATION
        self.gpio = None
        self.spi = None
        self.adc_vref = 3.3  # Raspberry Pi GPIO voltage
        self.adc_resolution = 1024  # MCP3008 = 10-bit
        self.calibration_factor = 1.0

        self._init_hardware()

    def _init_hardware(self):
        """Attempt to initialize GPIO and SPI. Fall back to simulation if unavailable."""
        try:
            import RPi.GPIO as GPIO
            import spidev

            GPIO.setmode(GPIO.BCM)
            GPIO.setwarnings(False)

            # Output pins
            for pin in [
                Pin.MUX_A_S0, Pin.MUX_A_S1, Pin.MUX_A_S2,
                Pin.MUX_B_S0, Pin.MUX_B_S1, Pin.MUX_B_S2,
                Pin.MUX_A_EN, Pin.MUX_B_EN,
                Pin.TDR_PULSE_OUT,
            ]:
                GPIO.setup(pin, GPIO.OUT, initial=GPIO.LOW)

            # Input pins
            GPIO.setup(Pin.TDR_ECHO_IN, GPIO.IN)
            GPIO.setup(Pin.POE_DETECT, GPIO.IN, pull_up_down=GPIO.PUD_DOWN)

            # Disable MUXes initially (active low enable)
            GPIO.output(Pin.MUX_A_EN, GPIO.HIGH)
            GPIO.output(Pin.MUX_B_EN, GPIO.HIGH)

            # SPI for MCP3008
            spi = spidev.SpiDev()
            spi.open(0, 0)
            spi.max_speed_hz = 1_000_000
            spi.mode = 0

            self.gpio = GPIO
            self.spi = spi
            self.mode = HardwareMode.REAL

            # Run calibration
            self._calibrate()

            logger.info("Hardware initialized successfully (GPIO + SPI)")

        except (ImportError, RuntimeError, FileNotFoundError) as e:
            logger.info(f"Hardware not available ({e}), using simulation mode")
            self.mode = HardwareMode.SIMULATION

    def _calibrate(self):
        """
        Read the known reference resistor to calibrate ADC readings.
        The reference channel has a precision 100Ω resistor.
        """
        if self.mode != HardwareMode.REAL:
            return

        raw = self._read_adc_raw(Pin.ADC_CH_CALIBRATION)
        if raw > 0:
            # Expected voltage across 100Ω with our measurement current
            expected_raw = 310  # Pre-calculated for our voltage divider
            self.calibration_factor = expected_raw / raw
            logger.info(f"ADC calibrated: factor={self.calibration_factor:.3f} (raw={raw})")

    # ─── Low-Level I/O ────────────────────────────────────────────────────

    def _read_adc_raw(self, channel: int) -> int:
        """Read raw 10-bit value from MCP3008 ADC channel (0-7)."""
        if self.mode != HardwareMode.REAL or not self.spi:
            return 0

        # MCP3008 SPI protocol: start bit, single-ended, channel select
        cmd = [1, (8 + channel) << 4, 0]
        reply = self.spi.xfer2(cmd)
        value = ((reply[1] & 0x03) << 8) | reply[2]
        return value

    def read_adc_voltage(self, channel: int) -> float:
        """Read calibrated voltage from ADC channel."""
        raw = self._read_adc_raw(channel)
        voltage = (raw * self.calibration_factor * self.adc_vref) / self.adc_resolution
        return round(voltage, 4)

    def read_resistance(self, channel: int = Pin.ADC_CH_RESISTANCE) -> float:
        """
        Measure resistance using voltage divider method.
        Circuit: 3.3V → 10kΩ → ADC_pin → R_unknown → GND
        R_unknown = R_known × (V_adc / (Vref - V_adc))
        """
        voltage = self.read_adc_voltage(channel)
        if voltage <= 0.01:
            return float('inf')  # Open circuit
        if voltage >= self.adc_vref - 0.01:
            return 0.0  # Short circuit

        r_known = 10_000  # 10kΩ reference
        r_unknown = r_known * (voltage / (self.adc_vref - voltage))
        return round(r_unknown, 1)

    def set_mux_channel(self, mux: str, channel: int):
        """
        Set the selected channel on a multiplexer.
        mux: 'A' (near-end) or 'B' (far-end)
        channel: 0-7 (maps to RJ45 pins 1-8)
        """
        if self.mode != HardwareMode.REAL:
            return

        if mux == 'A':
            pins = (Pin.MUX_A_S0, Pin.MUX_A_S1, Pin.MUX_A_S2)
            en = Pin.MUX_A_EN
        else:
            pins = (Pin.MUX_B_S0, Pin.MUX_B_S1, Pin.MUX_B_S2)
            en = Pin.MUX_B_EN

        # Set channel select bits
        for i, pin in enumerate(pins):
            self.gpio.output(pin, (channel >> i) & 1)

        # Enable MUX
        self.gpio.output(en, self.gpio.LOW)
        time.sleep(0.001)  # Settling time

    def disable_muxes(self):
        """Disable both multiplexers (high-impedance state)."""
        if self.mode != HardwareMode.REAL:
            return
        self.gpio.output(Pin.MUX_A_EN, self.gpio.HIGH)
        self.gpio.output(Pin.MUX_B_EN, self.gpio.HIGH)

    def send_tdr_pulse(self) -> float:
        """
        Send a TDR pulse and measure round-trip time.
        Returns: round-trip time in nanoseconds, or -1 if no reflection.
        """
        if self.mode != HardwareMode.REAL:
            return -1

        # Clear any previous state
        self.gpio.output(Pin.TDR_PULSE_OUT, self.gpio.LOW)
        time.sleep(0.0001)

        # Record start time, send pulse
        start = time.perf_counter_ns()
        self.gpio.output(Pin.TDR_PULSE_OUT, self.gpio.HIGH)
        time.sleep(0.000001)  # 1μs pulse
        self.gpio.output(Pin.TDR_PULSE_OUT, self.gpio.LOW)

        # Wait for echo (timeout: 5μs ≈ 500m cable)
        timeout = start + 5000
        while time.perf_counter_ns() < timeout:
            if self.gpio.input(Pin.TDR_ECHO_IN):
                elapsed = time.perf_counter_ns() - start
                return elapsed

        return -1  # No reflection detected (terminated or too long)

    def read_poe_voltage(self) -> float:
        """
        Read PoE voltage on cable.
        Uses voltage divider (10kΩ + 1kΩ) to scale 0-57V to 0-3.3V range.
        """
        adc_voltage = self.read_adc_voltage(Pin.ADC_CH_POE_V)
        # Reverse the voltage divider: V_actual = V_adc × (R1 + R2) / R2
        divider_ratio = (10_000 + 1_000) / 1_000  # 11:1
        actual_voltage = adc_voltage * divider_ratio
        return round(actual_voltage, 1)

    def detect_poe_present(self) -> bool:
        """Check if PoE voltage is present (digital threshold detection)."""
        if self.mode != HardwareMode.REAL:
            return False
        return bool(self.gpio.input(Pin.POE_DETECT))

    def cleanup(self):
        """Release GPIO resources."""
        if self.gpio:
            self.disable_muxes()
            self.gpio.cleanup()
            logger.info("GPIO cleaned up")
        if self.spi:
            self.spi.close()
