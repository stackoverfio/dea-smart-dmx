#!/usr/bin/env bash
set -euo pipefail

if [[ "${EUID}" != 0 ]]; then
  echo 'Eseguire lo script con sudo.' >&2
  exit 1
fi
base="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec bash "$base/install.sh"
