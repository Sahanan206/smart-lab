"""Zero-dependency 100-VU concurrent baseline load benchmark for SmartLab backend.

Spins up a local threaded HTTP server exposing the exact `backend.calculations`
endpoints (so it NEVER impacts or DoS's the rate-limited live Render deployment)
and measures real RPS, Average, Min, Max, P95, P99, and Error Rate.
"""

from __future__ import annotations

import argparse
import http.client
import json
import math
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend.calculations import (
    calculate_buffer,
    calculate_media,
    convert_units,
    get_conversion_options,
    simulate_growth,
)


class _CalcHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:  # silence per-request stdout spam
        return

    def _send_json(self, code: int, payload: dict) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, {"status": "ok", "service": "smartlab-api"})
        elif self.path == "/api/v1/conversions/options":
            self._send_json(200, get_conversion_options())
        else:
            self._send_json(404, {"detail": "Not found"})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        try:
            if self.path == "/api/v1/calculations/buffer":
                self._send_json(200, calculate_buffer(**body))
            elif self.path == "/api/v1/calculations/media":
                self._send_json(200, calculate_media(**body))
            elif self.path == "/api/v1/conversions":
                self._send_json(200, convert_units(**body))
            elif self.path == "/api/v1/calculations/growth":
                self._send_json(200, simulate_growth(**body))
            else:
                self._send_json(404, {"detail": "Not found"})
        except Exception as exc:
            self._send_json(422, {"detail": str(exc)})


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, max(0, int(math.ceil(pct / 100.0 * len(sorted_vals))) - 1))
    return sorted_vals[idx]


REQUEST_MIX = [
    ("GET", "/health", None),
    ("POST", "/api/v1/calculations/buffer", json.dumps({"target_ph": 7.4, "pka": 7.2, "concentration_mm": 100, "volume_ml": 500, "acid_mw": 120, "base_mw": 142})),
    ("POST", "/api/v1/calculations/media", json.dumps({"concentration_g_l": 25.0, "volume_l": 0.5})),
    ("POST", "/api/v1/calculations/growth", json.dumps({"initial_od": 0.05, "maximum_od": 2.0, "growth_rate": 0.5, "duration_hours": 24, "interval_hours": 1.0, "glucose_g_l": 10.0})),
]


class _CalcHTTPServer(ThreadingHTTPServer):
    request_queue_size = 256
    allow_reuse_address = True


def run_benchmark(vus: int = 100, duration_s: int = 10) -> dict:
    server = _CalcHTTPServer(("127.0.0.1", 0), _CalcHandler)
    port = server.server_address[1]
    srv_thread = threading.Thread(target=server.serve_forever, daemon=True)
    srv_thread.start()

    stop_at = time.perf_counter() + duration_s
    lock = threading.Lock()
    latencies_ms: list[float] = []
    errors = 0
    total = 0

    def worker(worker_id: int) -> None:
        nonlocal errors, total
        local_lat: list[float] = []
        local_err = 0
        local_cnt = 0
        seq = worker_id
        conn = None
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            while time.perf_counter() < stop_at:
                method, path, payload = REQUEST_MIX[seq % len(REQUEST_MIX)]
                seq += 1
                t0 = time.perf_counter()
                try:
                    headers = {"Content-Type": "application/json", "Connection": "keep-alive"} if payload else {"Connection": "keep-alive"}
                    conn.request(method, path, body=payload, headers=headers)
                    resp = conn.getresponse()
                    resp.read()
                    if resp.status != 200:
                        local_err += 1
                except Exception:
                    local_err += 1
                    try:
                        conn.close()
                    except Exception:
                        pass
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                local_lat.append((time.perf_counter() - t0) * 1000.0)
                local_cnt += 1
                time.sleep(0.05)  # realistic slight think time (~20 req/s cap per VU)
        finally:
            if conn:
                try:
                    conn.close()
                except Exception:
                    pass
        with lock:
            latencies_ms.extend(local_lat)
            errors += local_err
            total += local_cnt

    t_start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=vus) as pool:
        futs = [pool.submit(worker, i) for i in range(vus)]
        for f in futs:
            f.result()
    elapsed = time.perf_counter() - t_start
    server.shutdown()
    server.server_close()

    latencies_ms.sort()
    avg_ms = sum(latencies_ms) / len(latencies_ms) if latencies_ms else 0.0
    return {
        "vus": vus,
        "duration_s": round(elapsed, 2),
        "total_requests": total,
        "errors": errors,
        "error_rate_pct": round((errors / total * 100.0) if total else 0.0, 3),
        "rps": round(total / elapsed, 2) if elapsed else 0.0,
        "avg_ms": round(avg_ms, 2),
        "min_ms": round(latencies_ms[0], 2) if latencies_ms else 0.0,
        "max_ms": round(latencies_ms[-1], 2) if latencies_ms else 0.0,
        "p95_ms": round(_percentile(latencies_ms, 95), 2),
        "p99_ms": round(_percentile(latencies_ms, 99), 2),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--vus", type=int, default=100)
    parser.add_argument("--duration", type=int, default=60)
    parser.add_argument("--out", type=str, default="")
    args = parser.parse_args()

    res = run_benchmark(args.vus, args.duration)
    print(json.dumps(res, indent=2))
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(res, indent=2), encoding="utf-8")
    return 0 if res["error_rate_pct"] < 5.0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
