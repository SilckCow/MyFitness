#!/usr/bin/env python3
"""Shortcut for building the dashboard data and serving it locally.

``python app.py`` is equivalent to ``python main.py --format data-js --serve``:
it parses every input directory, regenerates MyFitnessApp/data.js and serves the
dashboard over HTTP. Pass ``--no-build`` to skip the parsing step and serve the
data.js that is already on disk.

Use main.py directly for the Excel workbooks, the standalone HTML charts, or any
of the date and path options.
"""

from __future__ import annotations

import sys
from pathlib import Path

from main import main as run_pipeline, serve_webapp

BASE_DIR = Path(__file__).parent
DEFAULT_PORT = 8080


if __name__ == "__main__":
    port = DEFAULT_PORT
    if "--port" in sys.argv:
        idx = sys.argv.index("--port")
        if idx + 1 < len(sys.argv):
            port = int(sys.argv[idx + 1])

    if "--no-build" in sys.argv:
        serve_webapp(BASE_DIR / "MyFitnessApp", port)
        sys.exit(0)

    sys.exit(run_pipeline(["--format", "data-js", "--serve", "--port", str(port)]))
