#!/usr/bin/env python3
"""Check mail environment forwarding without reading secrets or starting services."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile


def check_compose(path: Path) -> None:
    with tempfile.TemporaryDirectory(prefix="email-compose-") as docker_config:
        result = subprocess.run(
            ["docker", "compose", "--env-file", "/dev/null", "-f", str(path),
             "config", "--no-interpolate", "--format", "json"],
            env={"PATH": "/usr/bin:/bin", "DOCKER_CONFIG": docker_config},
            capture_output=True, text=True, check=True,
        )
    environment = json.loads(result.stdout)["services"]["auth"]["environment"]
    for name in ("EMAIL_PROVIDER", "EMAIL_API_KEY", "EMAIL_FROM"):
        if environment.get(name) != "${AUTH_" + name + ":-}":
            raise ValueError(f"{path.name}: auth must forward AUTH_{name} as {name}")
    if "AUTH_PUBLIC_BASE_URL" not in environment:
        raise ValueError(f"{path.name}: missing AUTH_PUBLIC_BASE_URL")
    print(f"{path.name}: email forwarding passed")


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    paths = [Path(path).resolve() for path in sys.argv[1:]] if len(sys.argv) > 1 else [
        root / "compose.yaml", root / "compose.lite.yaml",
    ]
    try:
        for path in paths:
            check_compose(path)
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError) as error:
        print(f"Email Compose check failed: {error}", file=sys.stderr)
        sys.exit(1)
