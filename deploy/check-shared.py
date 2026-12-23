"""Check resolved Compose data without emitting configuration or credentials."""

import json
import sys
from decimal import Decimal


def require(ok: bool, message: str) -> None:
    if not ok:
        raise SystemExit("Unsafe shared deployment: " + message)


def main() -> None:
    services = json.load(sys.stdin)["services"]
    expected = {"preflight", "web", "worker", "watchdog", "db", "redis", "extractor"}
    require(set(services) == expected, "unexpected services or active Caddy")
    release = services["web"]["image"].split(":")[-1]
    require(services["web"]["image"] == f"saldodrop-web:{release}", "unexpected web image")
    require(services["extractor"]["image"] == f"saldodrop-extractor:{release}", "unexpected extractor image")
    for role in ("worker", "watchdog"):
        require(services[role]["image"] == services["web"]["image"], "release mismatch")
    memory = 0
    cpu = Decimal(0)
    for name, service in services.items():
        limit = int(service.get("mem_limit", 0))
        quota = Decimal(str(service.get("cpus", 0)))
        require(quota > 0 and limit > 0, "missing resource cap")
        require(int(service.get("memswap_limit", 0)) == limit, "swap enabled")
        memory += limit
        cpu += quota
        require(service.get("network_mode") in (None, "none"), "unexpected network mode")
        require(not service.get("privileged"), "privileged container")
        ports = service.get("ports", [])
        if name != "web":
            require(not ports, "unexpected port publication")
            continue
        require(len(ports) == 1, "expected exactly one published web port")
        port = ports[0]
        require(
            port.get("host_ip") == "127.0.0.1"
            and str(port.get("published")) == "3001"
            and port.get("target") == 3000
            and port.get("protocol") == "tcp",
            "expected TCP 127.0.0.1:3001 -> 3000",
        )
        env = service["environment"]
        require(
            env.get("APP_URL") == env.get("NEXT_PUBLIC_APP_URL") == "https://saldodrop.com",
            "incorrect public origin",
        )
        require(env.get("UPLOAD_BODY_LIMIT") == "20000000", "upload cap mismatch")
    require(memory <= 3 * 1024**3 and cpu <= Decimal("1.5"), "budget exceeded")
    print(f"Shared proxy OK, {memory // 1024**2} MiB, {cpu} vCPU")


if __name__ == "__main__":
    main()
