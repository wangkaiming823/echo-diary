#!/bin/bash
# The release bundle is passed read-only. Screen captures are optional artifacts.
set -eu
exec python3 "$(dirname "$0")/apple-screens.py" "$@"
