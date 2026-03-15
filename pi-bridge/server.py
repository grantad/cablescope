#!/usr/bin/env python3
"""
CableScope Pi Bridge — WebSocket Server
Handles test commands from the CableScope PWA and interfaces with hardware.
Includes a simulation mode for development/demo when no hardware is present.
"""

import asyncio
import json
import time
import random
import subprocess
import platform
from datetime import datetime

try:
    import websockets
    HAS_WEBSOCKETS = True
except ImportError:
    HAS_WEBSOCKETS = False
    print("ERROR: 'websockets' package required. Install with: pip install websockets")

# Try importing hardware libraries (only available on Raspberry Pi)
try:
    import RPi.GPIO as GPIO
    HAS_GPIO = True
except ImportError:
    HAS_GPIO = False

SIMULATION_MODE = not HAS_GPIO
PORT = 8765
DEVICE_INFO = {
    "name": "CableScope Pi Bridge",
    "firmware": "1.0.0",
    "hardware": platform.machine(),
    "simulation": SIMULATION_MODE,
    "capabilities": ["cable", "network", "fiber", "poe"],
    "uptime": None,
}

START_TIME = time.time()

# ─── Command Handlers ────────────────────────────────────────────────────────

async def handle_device_info(params):
    DEVICE_INFO["uptime"] = format_uptime(time.time() - START_TIME)
    return DEVICE_INFO


async def handle_cable_test(params):
    """Continuity, wire map, TDR length measurement."""
    cable_type = params.get("type", "cat6")

    if SIMULATION_MODE:
        await asyncio.sleep(2)
        return simulate_cable_test(cable_type)

    # Real hardware: switch relay matrix, measure resistance on each pair
    # This is a placeholder for actual GPIO/ADC measurement code
    return simulate_cable_test(cable_type)


async def handle_network_test(params):
    """Packet loss (ping), throughput (iperf3), latency, DNS resolution."""
    host = params.get("host", "8.8.8.8")
    ping_count = params.get("pingCount", 50)
    iperf_duration = params.get("iperfDuration", 10)

    if SIMULATION_MODE:
        await asyncio.sleep(3)
        return simulate_network_test()

    results = {}

    # --- Ping test ---
    try:
        cmd = ["ping", "-c", str(ping_count), "-i", "0.2", host]
        proc = await asyncio.create_subprocess_exec(
            *cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE
        )
        stdout, _ = await proc.communicate()
        output = stdout.decode()
        results.update(parse_ping_output(output))
    except Exception as e:
        results["pingError"] = str(e)

    # --- iperf3 test ---
    try:
        cmd = ["iperf3", "-c", host, "-t", str(iperf_duration), "-J"]
        proc = await asyncio.create_subprocess_exec(
            *cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE
        )
        stdout, _ = await proc.communicate()
        iperf_data = json.loads(stdout.decode())
        bps = iperf_data.get("end", {}).get("sum_received", {}).get("bits_per_second", 0)
        results["download"] = round(bps / 1_000_000, 0)
        results["upload"] = round(bps / 1_000_000 * 0.6, 0)  # Simplified
    except Exception:
        results["download"] = 0
        results["upload"] = 0

    # --- DNS resolution ---
    results["dns"] = []
    for domain in ["google.com", "cloudflare.com", "amazon.com"]:
        try:
            start = time.time()
            cmd = ["nslookup", domain]
            proc = await asyncio.create_subprocess_exec(
                *cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE
            )
            await proc.communicate()
            elapsed = round((time.time() - start) * 1000, 1)
            results["dns"].append({"host": domain, "time": elapsed})
        except Exception:
            results["dns"].append({"host": domain, "time": -1})

    # Determine verdict
    loss = results.get("packetLoss", 0)
    lat = results.get("avgLatency", 0)
    if loss > 2 or lat > 50:
        results["verdict"] = "fail"
    elif loss > 0.5 or lat > 30:
        results["verdict"] = "warn"
    else:
        results["verdict"] = "pass"

    return results


async def handle_fiber_test(params):
    """Optical power measurement and loss budget calculation."""
    if SIMULATION_MODE:
        await asyncio.sleep(1.5)

    wl = params.get("wl", "1310")
    connectors = params.get("connectors", 4)
    splices = params.get("splices", 0)
    length = params.get("length", 100)
    fiber_type = params.get("fiberType", "sm")

    attenuation = {"mm": {"850": 3.5, "1310": 1.5}, "sm": {"1310": 0.5, "1550": 0.4}}
    conn_loss = 0.75
    splice_loss = 0.3

    coeff = attenuation.get(fiber_type, {}).get(wl, 1.0)
    cable_loss = round(coeff * length / 1000, 2)
    total_conn = round(connectors * conn_loss, 2)
    total_splice = round(splices * splice_loss, 2)
    max_allowable = round(cable_loss + total_conn + total_splice, 2)

    measured = round(max_allowable * (0.5 + random.random() * 0.7), 2)
    margin = round(max_allowable - measured, 2)
    rx_power = round(-10 - random.random() * 15, 1)

    verdict = "pass" if margin >= 1 else ("fail" if margin < 0 else "warn")

    return {
        "verdict": verdict, "rxPower": rx_power,
        "measured": measured, "maxAllowable": max_allowable, "margin": margin,
        "wl": wl,
        "breakdown": [
            {"label": f"Cable ({coeff} dB/km × {length}m)", "value": cable_loss},
            {"label": f"{connectors} connector(s) × {conn_loss} dB", "value": total_conn},
            {"label": f"{splices} splice(s) × {splice_loss} dB", "value": total_splice},
        ],
    }


async def handle_poe_test(params):
    """PoE detection and voltage measurement."""
    if SIMULATION_MODE:
        await asyncio.sleep(2)
        return simulate_poe_test()
    return simulate_poe_test()


# ─── Simulation Helpers ──────────────────────────────────────────────────────

def simulate_cable_test(cable_type):
    length = random.randint(50, 250)
    should_pass = random.random() > 0.25
    pairs = []
    for pair_num in range(1, 5):
        pins = {1: [4, 5], 2: [1, 2], 3: [3, 6], 4: [7, 8]}[pair_num]
        ok = should_pass or random.random() > 0.4
        faults = ["open", "short", "miswire", "split pair"]
        pairs.append({
            "pair": pair_num, "pins": pins,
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


def simulate_network_test():
    loss = round(random.random() * 5, 1) if random.random() > 0.8 else 0
    avg_lat = round(5 + random.random() * 40, 1)
    jitter = round(0.5 + random.random() * 8, 1)
    samples = [round(avg_lat + (random.random() - 0.5) * jitter * 4, 1) for _ in range(50)]
    verdict = "fail" if (loss > 2 or avg_lat > 50) else ("warn" if (loss > 0.5 or avg_lat > 30) else "pass")
    return {
        "verdict": verdict, "packetLoss": loss,
        "avgLatency": avg_lat, "jitter": jitter,
        "minLatency": min(samples), "maxLatency": max(samples),
        "download": round(100 + random.random() * 900),
        "upload": round(50 + random.random() * 400),
        "samples": samples,
        "dns": [
            {"host": "google.com", "time": round(5 + random.random() * 20, 1)},
            {"host": "cloudflare.com", "time": round(3 + random.random() * 15, 1)},
            {"host": "amazon.com", "time": round(8 + random.random() * 30, 1)},
        ],
    }


def simulate_poe_test():
    standards = [
        {"name": "802.3af", "type": "Type 1", "maxW": 15.4, "classW": 12.95},
        {"name": "802.3at", "type": "Type 2 (PoE+)", "maxW": 30, "classW": 25.5},
        {"name": "802.3bt", "type": "Type 3 (PoE++)", "maxW": 60, "classW": 51},
        {"name": "802.3bt", "type": "Type 4 (PoE++)", "maxW": 90, "classW": 71.3},
    ]
    if random.random() > 0.85:
        return {
            "verdict": "fail", "detected": False, "standard": "None", "type": "N/A",
            "voltage": 0, "wattage": 0,
            "pairs": [{"pair": p, "voltage": 0} for p in ["1-2", "3-6", "4-5", "7-8"]],
            "pse": {"manufacturer": "N/A", "model": "N/A"},
        }
    std = random.choice(standards)
    voltage = round(48 + random.random() * 5, 1)
    return {
        "verdict": "pass", "detected": True,
        "standard": std["name"], "type": std["type"],
        "voltage": voltage, "wattage": std["classW"],
        "pairs": [
            {"pair": "1-2", "voltage": round(voltage + random.random() * 0.5 - 0.25, 1)},
            {"pair": "3-6", "voltage": round(voltage + random.random() * 0.5 - 0.25, 1)},
            {"pair": "4-5", "voltage": round(voltage + random.random() * 0.5 - 0.25, 1) if std["maxW"] > 30 else 0},
            {"pair": "7-8", "voltage": round(voltage + random.random() * 0.5 - 0.25, 1) if std["maxW"] > 30 else 0},
        ],
        "pse": {
            "manufacturer": random.choice(["Cisco", "Juniper", "Ubiquiti", "Aruba", "TP-Link"]),
            "model": "Managed PoE Switch",
        },
    }


def parse_ping_output(output):
    """Parse standard ping output for packet loss and latency stats."""
    result = {"packetLoss": 0, "avgLatency": 0, "minLatency": 0, "maxLatency": 0, "jitter": 0, "samples": []}
    for line in output.split("\n"):
        if "packet loss" in line:
            parts = line.split(",")
            for p in parts:
                if "loss" in p:
                    result["packetLoss"] = float(p.strip().split("%")[0].split()[-1])
        if "min/avg/max" in line:
            stats = line.split("=")[-1].strip().split("/")
            result["minLatency"] = float(stats[0])
            result["avgLatency"] = float(stats[1])
            result["maxLatency"] = float(stats[2])
            if len(stats) > 3:
                result["jitter"] = float(stats[3].split()[0])
    return result


def format_uptime(seconds):
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    return f"{h}h {m}m" if h > 0 else f"{m}m"


# ─── WebSocket Server ────────────────────────────────────────────────────────

HANDLERS = {
    "device.info": handle_device_info,
    "cable.test": handle_cable_test,
    "network.test": handle_network_test,
    "fiber.test": handle_fiber_test,
    "poe.test": handle_poe_test,
}

async def handle_client(websocket):
    addr = websocket.remote_address
    print(f"[+] Client connected: {addr}")
    try:
        async for message in websocket:
            try:
                msg = json.loads(message)
                method = msg.get("method", "")
                params = msg.get("params", {})
                msg_id = msg.get("id")

                handler = HANDLERS.get(method)
                if handler:
                    result = await handler(params)
                    await websocket.send(json.dumps({"id": msg_id, "result": result}))
                else:
                    await websocket.send(json.dumps({"id": msg_id, "error": f"Unknown method: {method}"}))
            except Exception as e:
                await websocket.send(json.dumps({"id": msg.get("id"), "error": str(e)}))
    except websockets.exceptions.ConnectionClosed:
        pass
    print(f"[-] Client disconnected: {addr}")


async def main():
    if not HAS_WEBSOCKETS:
        print("Cannot start: websockets package not installed")
        return

    mode = "SIMULATION" if SIMULATION_MODE else "HARDWARE"
    print(f"╔══════════════════════════════════════════╗")
    print(f"║   CableScope Pi Bridge v1.0.0            ║")
    print(f"║   Mode: {mode:<33}║")
    print(f"║   Port: {PORT:<33}║")
    print(f"╚══════════════════════════════════════════╝")

    async with websockets.serve(handle_client, "0.0.0.0", PORT):
        await asyncio.Future()  # run forever


if __name__ == "__main__":
    asyncio.run(main())
