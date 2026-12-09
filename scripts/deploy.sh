#!/bin/sh
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
set -euo pipefail
DEPLOY_CHECKOUT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
source "$DEPLOY_CHECKOUT/scripts/deploy-profile.sh"
source "$DEPLOY_CHECKOUT/scripts/deploy-core.sh"
deploy_main "$@"
