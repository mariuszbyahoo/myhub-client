#!/bin/sh
# Runs at container start (nginx image: /docker-entrypoint.d), before 40-brand-shell.sh. Writes the run-time identity
# values into /runtime-config.js, which index.html loads before the bundle (src/runtimeConfig.js reads it). Nothing set =
# the committed default file stays as it is, and the app uses the values baked at build.
#
#   API_ADDRESS                 the API host, as REACT_APP_API_ADDRESS: host[:port], no scheme, no path
#   CLIENT_ID                   the OAuth client id, a GUID
#   REDIRECT_URI                https URL of the sign-in landing page
#   STATE_COOKIE_NAME           cookie names: letters, digits, "_", "-", "."
#   CODE_VERIFIER_COOKIE_NAME
#
# A value that is set but invalid stops the container.
set -eu
export LC_ALL=C

file="${RUNTIME_CONFIG_FILE:-/usr/share/nginx/html/runtime-config.js}"

fail() { echo "30-runtime-config.sh: $1" >&2; exit 1; }

# JSON string body. The checks below leave printable ASCII only; quotes and backslashes are escaped, and <, >, & become
# \u escapes so the file can never contain markup such as a closing script tag.
json_escape() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/</\\u003c/g' -e 's/>/\\u003e/g' -e 's/&/\\u0026/g'
}

# grep matches line by line, so a value with a line break is refused before the pattern is tried.
nl='
'
matches() {
  case "$1" in *"$nl"*) return 1 ;; esac
  printf '%s' "$1" | grep -Eq "$2"
}

body=""
add() { body="${body:+$body,}\"$1\":\"$(json_escape "$2")\""; }

if [ -n "${API_ADDRESS:-}" ]; then
  matches "$API_ADDRESS" '^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$' ||
    fail "API_ADDRESS must be a host with an optional port, without scheme or path (e.g. api.example.com)"
  add apiAddress "$API_ADDRESS"
fi
if [ -n "${CLIENT_ID:-}" ]; then
  matches "$CLIENT_ID" '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$' ||
    fail "CLIENT_ID must be a GUID"
  add clientId "$CLIENT_ID"
fi
if [ -n "${REDIRECT_URI:-}" ]; then
  # One line of printable ASCII without spaces (a URL is percent-encoded), starting with https://host.
  matches "$REDIRECT_URI" '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[!-~]*)?$' ||
    fail "REDIRECT_URI must be an https URL"
  add redirectUri "$REDIRECT_URI"
fi
for name in STATE_COOKIE_NAME CODE_VERIFIER_COOKIE_NAME; do
  eval "value=\${$name:-}"
  [ -n "$value" ] || continue
  matches "$value" '^[A-Za-z0-9_.-]+$' || fail "$name must be a plain cookie name (letters, digits, _ - .)"
  case "$name" in
    STATE_COOKIE_NAME) add stateCookieName "$value" ;;
    *) add codeVerifierCookieName "$value" ;;
  esac
done

[ -n "$body" ] || exit 0
printf 'window.__APP_CONFIG__ = {%s};\n' "$body" > "$file.tmp"
mv "$file.tmp" "$file"
chmod 644 "$file"
