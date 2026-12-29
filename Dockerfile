# ── MyHub ClientApp (React CRA/craco) -> static, served by nginx ───────────────
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# CRA bakes REACT_APP_* at build time. The five identity values are optional: API_ADDRESS, CLIENT_ID, REDIRECT_URI,
# STATE_COOKIE_NAME and CODE_VERIFIER_COOKIE_NAME in the container's environment override them key by key at start
# (docker/30-runtime-config.sh, src/runtimeConfig.js). An image built without them needs those values at run time.
ARG REACT_APP_API_ADDRESS
ARG REACT_APP_CLIENT_ID
ARG REACT_APP_REDIRECT_URI
ARG REACT_APP_STATE_COOKIE_NAME=myhub_oauth_state
ARG REACT_APP_CODE_VERIFIER_COOKIE_NAME=myhub_pkce_verifier
# Branding seam. MyHub is the sole brand; this key only drives the prebuild asset staging
# (scripts/stage-brand-assets.js copies brand-assets/<key>/ into public/branding). SITE_NAME/ACCENT
# stay optional per-deployment overrides.
ARG REACT_APP_BRAND_KEY=myhub
ARG REACT_APP_BRAND_SITE_NAME
ARG REACT_APP_BRAND_ACCENT
ENV REACT_APP_API_ADDRESS=$REACT_APP_API_ADDRESS \
    REACT_APP_CLIENT_ID=$REACT_APP_CLIENT_ID \
    REACT_APP_REDIRECT_URI=$REACT_APP_REDIRECT_URI \
    REACT_APP_STATE_COOKIE_NAME=$REACT_APP_STATE_COOKIE_NAME \
    REACT_APP_CODE_VERIFIER_COOKIE_NAME=$REACT_APP_CODE_VERIFIER_COOKIE_NAME \
    REACT_APP_BRAND_KEY=$REACT_APP_BRAND_KEY \
    REACT_APP_BRAND_SITE_NAME=$REACT_APP_BRAND_SITE_NAME \
    REACT_APP_BRAND_ACCENT=$REACT_APP_BRAND_ACCENT
# Do not treat the (pre-existing) eslint warnings as errors in the image build.
ENV CI=false
# No source maps in the shipped image: they would embed the ORIGINAL source of every module — which
# would re-expose the excluded brand's source (asset paths etc.) even though its runtime code/CSS is
# gone. Omitting maps keeps the bundle isolated (and smaller).
ENV GENERATE_SOURCEMAP=false
# `npm run build` runs the `prebuild` hook first -> stages brand-assets/$REACT_APP_BRAND_KEY/ into
# public/branding before CRA copies public/ into build/.
RUN npm run build

FROM nginx:alpine AS runtime
COPY --from=build /app/build /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
# At container start, in name order: run-time identity values into /runtime-config.js, then per-instance shell meta from
# BRAND_* / API_UPSTREAM. Each is a no-op when none of its variables is set.
COPY docker/30-runtime-config.sh /docker-entrypoint.d/30-runtime-config.sh
COPY docker/40-brand-shell.sh /docker-entrypoint.d/40-brand-shell.sh
RUN chmod 755 /docker-entrypoint.d/30-runtime-config.sh /docker-entrypoint.d/40-brand-shell.sh && mkdir -p /etc/nginx/brand
EXPOSE 80
