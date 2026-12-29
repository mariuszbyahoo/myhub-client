#!/bin/sh
# Runs at container start (nginx image: /docker-entrypoint.d). Writes the per-instance nginx includes that
# nginx.conf picks up from /etc/nginx/brand. Nothing set = nothing written = the shell exactly as built.
#
#   BRAND_TITLE, BRAND_DESCRIPTION   <title>, description and og:title/og:description
#   BRAND_LANG                       <html lang>; the SPA starts in it (two-letter code)
#   BRAND_FAVICON, BRAND_APPLE_TOUCH_ICON, BRAND_STYLESHEET   paths, normally under /brand/
#   BRAND_OG_IMAGE                   ABSOLUTE URL (crawlers do not resolve a relative one)
#   BRAND_NOINDEX=true               robots meta + X-Robots-Tag + robots.txt "Disallow: /"
#   API_UPSTREAM                     this stack's own API, e.g. http://acme-api:8080
set -eu

dir="${BRAND_CONF_DIR:-/etc/nginx/brand}"
mkdir -p "$dir"
rm -f "$dir/shell.conf" "$dir/server.conf" "$dir/upstream.conf"

# HTML-escapes a value. Quotes, backslash and "$" become entities too, so the result is also safe inside a
# single-quoted nginx string (where "$" would otherwise start a variable and cannot be escaped).
esc() {
  printf '%s' "$1" | tr '\n\r\t' '   ' |
    sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g' -e 's/"/\&quot;/g' \
        -e "s/'/\\&#39;/g" -e 's/\$/\&#36;/g' -e 's/\\/\&#92;/g'
}

shell=""
head=""
replace() { shell="${shell}sub_filter '$1' '$2';
"; }

if [ -n "${BRAND_LANG:-}" ]; then
  case "$BRAND_LANG" in
    [a-z][a-z]) replace '<html lang="en">' "<html lang=\"$BRAND_LANG\">" ;;
    *) echo "BRAND_LANG must be a two-letter code" >&2; exit 1 ;;
  esac
fi
if [ -n "${BRAND_TITLE:-}" ]; then
  v="$(esc "$BRAND_TITLE")"
  replace '<title>MyHub</title>' "<title>$v</title>"
  # The manifest names MyHub and its icons; without it an install uses the title and the touch icon.
  replace '<link rel="manifest" href="/manifest.json"/>' ''
  head="$head<meta property=\"og:title\" content=\"$v\"/><meta property=\"og:site_name\" content=\"$v\"/>"
fi
if [ -n "${BRAND_DESCRIPTION:-}" ]; then
  v="$(esc "$BRAND_DESCRIPTION")"
  replace '<meta name="description" content="MyHub - your own video streaming platform"/>' "<meta name=\"description\" content=\"$v\"/>"
  head="$head<meta property=\"og:description\" content=\"$v\"/>"
fi
if [ -n "${BRAND_FAVICON:-}" ]; then
  replace '<link rel="icon" href="/favicon.ico"/>' "<link rel=\"icon\" href=\"$(esc "$BRAND_FAVICON")\"/>"
fi
if [ -n "${BRAND_APPLE_TOUCH_ICON:-}" ]; then
  replace '<link rel="apple-touch-icon" href="/logo192.png"/>' "<link rel=\"apple-touch-icon\" href=\"$(esc "$BRAND_APPLE_TOUCH_ICON")\"/>"
fi
if [ -n "${BRAND_OG_IMAGE:-}" ]; then
  head="$head<meta property=\"og:type\" content=\"website\"/><meta property=\"og:image\" content=\"$(esc "$BRAND_OG_IMAGE")\"/><meta name=\"twitter:card\" content=\"summary_large_image\"/>"
fi
if [ -n "${BRAND_STYLESHEET:-}" ]; then
  head="$head<link rel=\"stylesheet\" href=\"$(esc "$BRAND_STYLESHEET")\"/>"
fi
if [ "${BRAND_NOINDEX:-}" = "true" ]; then
  head="$head<meta name=\"robots\" content=\"noindex,nofollow\"/>"
  shell="${shell}add_header X-Robots-Tag \"noindex, nofollow\" always;
"
  cat > "$dir/server.conf" <<'CONF'
location = /robots.txt {
    default_type text/plain;
    return 200 "User-agent: *\nDisallow: /\n";
}
CONF
fi

[ -z "$head" ] || replace '</head>' "$head</head>"
[ -z "$shell" ] || printf '%s' "$shell" > "$dir/shell.conf"

if [ -n "${API_UPSTREAM:-}" ]; then
  printf '%s' "$API_UPSTREAM" | grep -Eq '^http://[A-Za-z0-9.-]+(:[0-9]+)?$' ||
    { echo "API_UPSTREAM must look like http://host:port" >&2; exit 1; }
  printf 'set $entry_notice_upstream %s;\n' "$API_UPSTREAM" > "$dir/upstream.conf"
fi
