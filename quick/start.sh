#!/bin/bash
set -euo pipefail

children=()
stop() {
    trap - EXIT TERM INT
    if (( ${#children[@]} )); then
        kill -TERM "${children[@]}" 2>/dev/null || true
        wait || true
    fi
}
trap stop EXIT
trap 'exit 0' TERM INT

# Keep existing three-service deployments on the external backend until
# Compose explicitly selects the combined image. Never open a fresh SQLite book.
case "${QUICK_MODE:-gateway}" in
    combined)
        if [[ ${EBK_DATABASE_TYPE:-} != postgres ]]; then
            echo "Combined mode requires EBK_DATABASE_TYPE=postgres" >&2
            exit 1
        fi
        : "${EBK_DATABASE_HOST:?}" "${EBK_DATABASE_NAME:?}" "${EBK_DATABASE_USER:?}" \
          "${EBK_DATABASE_PASSWD:?}" "${EBK_SECURITY_SECRET_KEY:?}" "${EBK_SERVER_ROOT_URL:?}"
        (
            unset AI_PROVIDERS
            cd /ezbookkeeping
            export EBK_SERVER_HTTP_ADDR=127.0.0.1 EBK_SERVER_HTTP_PORT=8090
            exec ./ezbookkeeping server run
        ) &
        children+=("$!")
        # Keep database credentials and the signing key out of the other processes.
        unset "${!EBK_@}"
        export EBK_URL=http://127.0.0.1:8090
        conf=/app/combined.conf
        ;;
    gateway)
        if [[ -n ${EBK_DATABASE_TYPE:-} ]]; then
            echo "Set QUICK_MODE=combined when using the bundled backend" >&2
            exit 1
        fi
        conf=/app/nginx.conf
        ;;
    *) echo "Unsupported QUICK_MODE" >&2; exit 1 ;;
esac
python server.py &
children+=("$!")
unset AI_PROVIDERS
nginx -c "$conf" -g 'daemon off;' &
children+=("$!")
# A child exiting unexpectedly must not leave a half-working container.
wait -n || true
exit 1
