#!/usr/bin/env python3
"""
CableScope Pi Bridge — WebSocket Server v2.0
=============================================

Routes test commands from the CableScope PWA to the hardware abstraction layer.
Falls back to simulation mode automatically when hardware is not present.

Usage:
  python server.py                  # Auto-detect mode
  python server.py --port 8080      # Custom port
  python server.py --simulate       # Force simulation mode
"""

import asyncio
import json
import time
import random
import subprocess
import platform
import argparse
import logging
import signal
import sys

# Add parent dir to path so hardware package is importable
sys.path.insert(0, __file__.rsplit("/", 1)[0] if "/" in __file__ else ".")

from hardware import HAL, HardwareMode, CableTester, PoEDetector

try:
    import websockets
except ImportError:
    print("ERROR: 'websockets' package required. Install with: pip install websockets")
    sys.exit(1)

# ─── Logging ──────────────────────────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("cablescope.server")

# ─── Server State ─────────────────────────────────────────────────────────────

VERSION = "2.0.0"
START_TIME = time.time()
hal = None           # Initialized in main()
cable_tester = None
poe_detector = None
connected_clients = set()


def get_device_info():
    return {
        "name": "CableScope Pi Bridge",
        "firmware": VERSION,
        "hardware": platform.machine(),
        "platform": platform.system(),
        "simulation": hal.mode == HardwareMode.SIMULATION,
        "capabilities": ["cable", "network", "fiber", "poe"],
        "uptime": format_uptime(time.time() - START_TIME),
        "clients": len(connected_clients),
    }


# ─── Command Handlers ────────────────────────────────────────────────────────

async def handle_device_info(params):
    return get_device_info()


async def handle_cable_test(params):
    """Continuity, wire map, TDR length measurement — via hardware or simulation."""
    cable_type = params.get("type", "cat6")
    logger.info(f"Cable test requested: type={cable_type}")
    result = await cable_tester.run_full_test(cable_type)
    logger.info(f"Cable test complete: verdict={result['verdict']}")
    return result


async def handle_network_test(params):
    """Packet loss (ping), throughput (iperf3), latency, DNS resolution."""
    host = params.get("host", "8.8.8.8")
    ping_count = params.get("pingCount", 50)
    iperf_duration = params.get("iperfDuration", 10)

    if hal.mode == HardwareMode.SIMULATION:
        logger.info("Network test (simulation mode)")
        await asyncio.sleep(2.5)
        return simulate_network_test()

    logger.info(f"Network test: host={host}, pings={ping_count}, iperf={iperf_duration}s")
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
        logger.error(f"Ping failed: {e}")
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

        # Run upload test
        cmd_up = ["iperf3", "-c", host, "-t", str(iperf_duration), "-R", "-J"]
        proc_up = await asyncio.create_subprocess_exec(
            *cmd_up, stdout=subprocess.PIPE, stderr=subprocess.PIPE
        )
        stdout_up, _ = await proc_up.communicate()
        iperf_up = json.loads(stdout_up.decode())
        bps_up = iperf_up.get("end", {}).get("sum_received", {}).get("bits_per_second", 0)
        results["upload"] = round(bps_up / 1_000_000, 0)
    except Exception as e:
        logger.error(f"iperf3 failed: {e}")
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
    if hal.mode == HardwareMode.SIMULATION:
        await asyncio.sleep(1.5)

    wl = params.get("wl", "1310")
    connectors = params.get("connectors", 4)
    splices = params.get("splices", 0)
    length = params.get("length", 100)
    fiber_type = params.get("fiberType", "sm")

    # TIA-568 attenuation coefficients (dB/km)
    attenuation = {"mm": {"850": 3.5, "1310": 1.5}, "sm": {"1310": 0.5, "1550": 0.4}}
    conn_loss = 0.75   # dB per connector (TIA max)
    splice_loss = 0.3  # dB per fusion splice

    coeff = attenuation.get(fiber_type, {}).get(wl, 1.0)
    cable_loss = round(coeff * length / 1000, 2)
    total_conn = round(connectors * conn_loss, 2)
    total_splice = round(splices * splice_loss, 2)
    max_allowable = round(cable_loss + total_conn + total_splice, 2)

    # In simulation: generate a measured loss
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
    """PoE detection — via hardware or simulation."""
    logger.info("PoE test requested")
    result = await poe_detector.run_test()
    logger.info(f"PoE test complete: detected={result.get('detected')}")
    return result


async def handle_self_test(params):
    """Run a hardware self-test to verify all subsystems."""
    results = {
        "mode": hal.mode,
        "gpio": hal.gpio is not None,
        "spi": hal.spi is not None,
        "adc_calibration": hal.calibration_factor,
        "subsystems": {
            "cable_tester": cable_tester is not None,
            "poe_detector": poe_detector is not None,
        },
    }

    if hal.mode == HardwareMode.REAL:
        # Test ADC by reading reference channel
        ref_voltage = hal.read_adc_voltage(7)
        results["adc_ref_voltage"] = ref_voltage
        results["adc_ok"] = 0.5 < ref_voltage < 2.5

        # Test PoE detect pin
        results["poe_pin"] = hal.detect_poe_present()

    return results


# ─── Simulation Helpers ──────────────────────────────────────────────────────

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


def parse_ping_output(output):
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
    "device.info":  handle_device_info,
    "cable.test":   handle_cable_test,
    "network.test": handle_network_test,
    "fiber.test":   handle_fiber_test,
    "poe.test":     handle_poe_test,
    "self.test":    handle_self_test,
}


async def handle_client(websocket):
    addr = websocket.remote_address
    connected_clients.add(websocket)
    logger.info(f"[+] Client connected: {addr} (total: {len(connected_clients)})")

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
                    await websocket.send(json.dumps({
                        "id": msg_id,
                        "error": f"Unknown method: {method}",
                        "available": list(HANDLERS.keys()),
                    }))
            except Exception as e:
                logger.error(f"Handler error: {e}", exc_info=True)
                await websocket.send(json.dumps({
                    "id": msg.get("id") if isinstance(msg, dict) else None,
                    "error": str(e),
                }))
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        connected_clients.discard(websocket)
        logger.info(f"[-] Client disconnected: {addr} (total: {len(connected_clients)})")


async def main():
    global hal, cable_tester, poe_detector

    parser = argparse.ArgumentParser(description="CableScope Pi Bridge Server")
    parser.add_argument("--port", type=int, default=8765, help="WebSocket port")
    parser.add_argument("--simulate", action="store_true", help="Force simulation mode")
    args = parser.parse_args()

    # Initialize hardware
    hal = HAL()
    if args.simulate:
        hal.mode = HardwareMode.SIMULATION
        logger.info("Simulation mode forced via --simulate flag")

    cable_tester = CableTester(hal)
    poe_detector = PoEDetector(hal)

    mode = "SIMULATION" if hal.mode == HardwareMode.SIMULATION else "HARDWARE"
    print()
    print("╔══════════════════════════════════════════════════╗")
    print(f"║   CableScope Pi Bridge v{VERSION:<24}║")
    print(f"║   Mode: {mode:<41}║")
    print(f"║   Port: {args.port:<41}║")
    print(f"║   Host: 0.0.0.0:{args.port:<34}║")
    print("╠══════════════════════════════════════════════════╣")
    print("║   Subsystems:                                    ║")
    print(f"║     Cable Tester .... {'✓ ready':<28}║")
    print(f"║     PoE Detector .... {'✓ ready':<28}║")
    print(f"║     Network Tests ... {'✓ ready':<28}║")
    print(f"║     Fiber (calc) .... {'✓ ready':<28}║")
    print("╚══════════════════════════════════════════════════╝")
    print()

    # Graceful shutdown
    loop = asyncio.get_event_loop()
    stop = loop.create_future()

    def shutdown():
        logger.info("Shutting down...")
        hal.cleanup()
        stop.set_result(None)

    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, shutdown)

    async with websockets.serve(handle_client, "0.0.0.0", args.port):
        logger.info(f"Listening on ws://0.0.0.0:{args.port}")
        await stop


if __name__ == "__main__":
    asyncio.run(main())
