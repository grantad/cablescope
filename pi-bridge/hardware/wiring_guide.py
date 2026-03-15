# CableScope Hardware Wiring Guide
# ==================================
#
# This document describes how to wire the CableScope hardware to a Raspberry Pi 4.
# Total BOM cost: ~$30-50 in components + a Raspberry Pi (~$35-75).
#
# ┌─────────────────────────────────────────────────────────────────────────┐
# │                     SYSTEM BLOCK DIAGRAM                               │
# │                                                                        │
# │  ┌──────────┐    ┌────────────┐    ┌──────────┐    ┌──────────────┐   │
# │  │  RJ45    │───▶│ 74HC4051   │───▶│ MCP3008  │───▶│ Raspberry Pi │   │
# │  │ Breakout │    │ MUX ×2     │    │ ADC      │    │ GPIO / SPI   │   │
# │  └──────────┘    └────────────┘    └──────────┘    └──────────────┘   │
# │       │                                                  │             │
# │       │          ┌────────────┐                          │             │
# │       └─────────▶│ 74HC14     │─────────────────────────▶│             │
# │                  │ TDR Pulse  │                          │             │
# │                  └────────────┘                          │             │
# │                                                          │             │
# │       │          ┌────────────┐                          │             │
# │       └─────────▶│ Voltage    │─────────────────────────▶│             │
# │                  │ Divider    │ (PoE safe)               │             │
# │                  └────────────┘                          │             │
# └─────────────────────────────────────────────────────────────────────────┘


# ═══════════════════════════════════════════════════════════════════════════
# BILL OF MATERIALS (BOM)
# ═══════════════════════════════════════════════════════════════════════════

BOM = [
    # Core
    {"qty": 1, "part": "Raspberry Pi 4 Model B (2GB+)",       "cost": "$35-75", "notes": "Any Pi 4 or Pi 5 works"},
    {"qty": 1, "part": "RJ45 breakout board",                 "cost": "$5",     "notes": "Female jack → screw terminals"},
    {"qty": 1, "part": "MicroSD card (16GB+)",                "cost": "$8",     "notes": "For Raspberry Pi OS"},
    {"qty": 1, "part": "USB-C power supply (5V/3A)",          "cost": "$10",    "notes": "Official RPi PSU recommended"},

    # ADC
    {"qty": 1, "part": "MCP3008 10-bit ADC",                  "cost": "$4",     "notes": "SPI, 8 channels, 200ksps"},

    # Multiplexers
    {"qty": 2, "part": "74HC4051 8:1 analog MUX",             "cost": "$1 ea",  "notes": "One for near-end, one for far-end"},

    # TDR Circuit
    {"qty": 1, "part": "74HC14 hex Schmitt-trigger inverter",  "cost": "$0.50",  "notes": "Pulse shaping for TDR"},
    {"qty": 1, "part": "50Ω precision resistor",               "cost": "$0.25",  "notes": "Series termination for TDR pulse"},

    # Signal Switching
    {"qty": 2, "part": "CD4066 quad bilateral switch",         "cost": "$0.50 ea", "notes": "Signal routing"},

    # Measurement
    {"qty": 1, "part": "100Ω 0.1% precision resistor",        "cost": "$1",     "notes": "ADC calibration reference"},
    {"qty": 4, "part": "10kΩ 1% resistor",                    "cost": "$0.10 ea", "notes": "Voltage divider (high side)"},
    {"qty": 4, "part": "1kΩ 1% resistor",                     "cost": "$0.10 ea", "notes": "Voltage divider (low side)"},
    {"qty": 1, "part": "Optocoupler (e.g., PC817)",           "cost": "$0.30",  "notes": "PoE galvanic isolation"},

    # Misc
    {"qty": 1, "part": "Breadboard or perfboard",             "cost": "$3",     "notes": "Prototyping"},
    {"qty": 1, "part": "Jumper wire kit",                      "cost": "$5",     "notes": "Male-to-female for Pi GPIO"},
    {"qty": 1, "part": "100nF ceramic capacitor ×5",          "cost": "$0.50",  "notes": "Decoupling for ICs"},
]


# ═══════════════════════════════════════════════════════════════════════════
# GPIO PIN CONNECTIONS
# ═══════════════════════════════════════════════════════════════════════════
#
# Raspberry Pi 4 — 40-pin header (BCM numbering)
# ────────────────────────────────────────────────
#
#              ┌──────────────────┐
#   3.3V  [1] │ ●  ○             │ [2]  5V
#  GPIO2  [3] │ ○  ○             │ [4]  5V
#  GPIO3  [5] │ ○  ○             │ [6]  GND
#  GPIO4  [7] │ ○  ○             │ [8]  GPIO14
#    GND  [9] │ ○  ○             │ [10] GPIO15
# GPIO17 [11] │ ●  ○             │ [12] GPIO18
# GPIO27 [13] │ ●  ○             │ [14] GND
# GPIO22 [15] │ ●  ○             │ [16] GPIO23  ●
#   3.3V [17] │ ○  ○             │ [18] GPIO24  ●
# GPIO10 [19] │ ●  ○             │ [20] GND
#  GPIO9 [21] │ ●  ●             │ [22] GPIO25  ●
# GPIO11 [23] │ ●  ○             │ [24] GPIO8   ●
#    GND [25] │ ○  ○             │ [26] GPIO7
#  GPIO0 [27] │ ○  ○             │ [28] GPIO1
#  GPIO5 [29] │ ●  ○             │ [30] GND
#  GPIO6 [31] │ ●  ●             │ [32] GPIO12  ●
# GPIO13 [33] │ ●  ○             │ [34] GND
# GPIO19 [35] │ ○  ●             │ [36] GPIO16  ●
# GPIO26 [37] │ ○  ○             │ [38] GPIO20
#    GND [39] │ ○  ○             │ [40] GPIO21
#              └──────────────────┘
#
# ● = Used by CableScope (see connections below)

WIRING = {
    # MCP3008 ADC ↔ Raspberry Pi SPI0
    "MCP3008": {
        "VDD":  "3.3V (Pin 1)",
        "VREF": "3.3V (Pin 1)",
        "AGND": "GND  (Pin 6)",
        "DGND": "GND  (Pin 6)",
        "CLK":  "GPIO11 / SPI0_SCLK (Pin 23)",
        "DOUT": "GPIO9  / SPI0_MISO (Pin 21)",
        "DIN":  "GPIO10 / SPI0_MOSI (Pin 19)",
        "CS":   "GPIO8  / SPI0_CE0  (Pin 24)",
    },

    # MUX A (Near-end pair selection)
    "74HC4051_A": {
        "VCC": "3.3V (Pin 1)",
        "GND": "GND  (Pin 6)",
        "S0":  "GPIO17 (Pin 11)",
        "S1":  "GPIO27 (Pin 13)",
        "S2":  "GPIO22 (Pin 15)",
        "EN":  "GPIO23 (Pin 16) — Active LOW",
        "COM": "→ MCP3008 CH1 (resistance measurement)",
        "Y0-Y7": "→ RJ45 pins 1-8 (via 10kΩ current-limiting resistors)",
    },

    # MUX B (Far-end pair selection)
    "74HC4051_B": {
        "VCC": "3.3V (Pin 1)",
        "GND": "GND  (Pin 6)",
        "S0":  "GPIO5  (Pin 29)",
        "S1":  "GPIO6  (Pin 31)",
        "S2":  "GPIO13 (Pin 33)",
        "EN":  "GPIO24 (Pin 18) — Active LOW",
        "COM": "→ GND (via current-sensing resistor)",
        "Y0-Y7": "→ RJ45 pins 1-8 (far-end breakout)",
    },

    # TDR Pulse Circuit
    "TDR": {
        "74HC14_IN1":  "GPIO25 (Pin 22) — Pulse trigger",
        "74HC14_OUT1": "→ 50Ω resistor → RJ45 pin (via MUX A)",
        "COMPARATOR_OUT": "GPIO12 (Pin 32) — Echo detection input",
    },

    # PoE Detection
    "PoE": {
        "VOLTAGE_DIVIDER": "RJ45 → 10kΩ → ADC CH0 → 1kΩ → GND",
        "DETECT_PIN":      "GPIO16 (Pin 36) — Digital HIGH when PoE present",
        "OPTOCOUPLER":     "Between cable PoE and GPIO16 for isolation",
    },
}


# ═══════════════════════════════════════════════════════════════════════════
# MCP3008 CHANNEL ASSIGNMENTS
# ═══════════════════════════════════════════════════════════════════════════

ADC_CHANNELS = {
    0: "PoE voltage measurement (via 11:1 voltage divider)",
    1: "Wire resistance measurement (MUX A common)",
    2: "Characteristic impedance (TDR reflection amplitude)",
    3: "TDR return pulse amplitude",
    4: "(Reserved for future use)",
    5: "(Reserved for future use)",
    6: "(Reserved for future use)",
    7: "Calibration reference (100Ω precision resistor)",
}


# ═══════════════════════════════════════════════════════════════════════════
# SAFETY NOTES
# ═══════════════════════════════════════════════════════════════════════════

SAFETY = """
⚠️  CRITICAL SAFETY INFORMATION
═══════════════════════════════

1. PoE VOLTAGE: Active PoE cables carry 48-57V DC which WILL DAMAGE the
   Raspberry Pi GPIO (rated for 3.3V). ALWAYS use the voltage divider
   (10kΩ : 1kΩ) and optocoupler isolation.

2. NEVER connect a live PoE cable directly to the RJ45 breakout without
   the voltage divider circuit in place.

3. The voltage divider reduces 57V → 5.18V. The MCP3008 ADC input is
   clamped by its internal diodes when connected to 3.3V VREF.
   An additional Zener diode (3.3V) across the ADC input is recommended.

4. For the TDR circuit, use the 50Ω series resistor to limit current.

5. Always power down the Raspberry Pi before making wiring changes.

6. Use a fuse (100mA) on the RJ45 breakout cable-side for protection.
"""


# ═══════════════════════════════════════════════════════════════════════════
# QUICK START SETUP
# ═══════════════════════════════════════════════════════════════════════════

SETUP_STEPS = """
Quick Start (Raspberry Pi Setup)
═════════════════════════════════

1. Flash Raspberry Pi OS (Lite or Desktop) to MicroSD card
   $ sudo rpi-imager

2. Enable SPI interface
   $ sudo raspi-config
   → Interface Options → SPI → Enable

3. Install Python dependencies
   $ sudo apt install python3-pip python3-spidev
   $ pip install websockets spidev RPi.GPIO

4. Clone and run CableScope
   $ git clone https://github.com/grantad/cablescope.git
   $ cd cablescope/pi-bridge
   $ python3 server.py

5. Connect from phone/tablet
   Open http://<pi-ip>:5173 in Chrome
   Tap the "Disconnected" badge → Enter Pi IP → Connect

6. To run in simulation mode (no hardware needed)
   $ python3 server.py --simulate
"""


if __name__ == "__main__":
    print(SAFETY)
    print(SETUP_STEPS)
    print("\nBill of Materials:")
    print("-" * 80)
    total_min = 0
    for item in BOM:
        cost_str = item['cost'].replace('$', '').split('-')[0].split(' ')[0]
        try:
            total_min += float(cost_str) * item['qty']
        except ValueError:
            pass
        print(f"  {item['qty']}× {item['part']:<45} {item['cost']:<12} {item['notes']}")
    print("-" * 80)
    print(f"  Estimated total: ~${total_min:.0f}-${total_min*1.5:.0f}")
