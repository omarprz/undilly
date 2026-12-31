#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
voice=$(node --input-type=module -e "import { resolveCompanion,voices } from './src/companions.js'; console.log(voices[resolveCompanion().voice.id].providerId)")
[[ "$voice" =~ ^[a-zA-Z0-9_-]{4,80}$ ]] || exit 2
avatar=${UNDILLY_AVATAR:-classic}
org=${FLY_ORG:-personal}
sprite=${SPRITE_NAME:-undilly}
target=(-o "$org" -s "$sprite")
remote(){ fly sprites exec "${target[@]}" --no-port-forward -- "$@"; }
# The organization default does not determine the version of an existing Sprite.
[[ "$sprite" =~ ^[a-z0-9-]+$ ]] || exit 2
metadata=$(fly sprites api -o "$org" "/v1/sprites/$sprite" -H 'Sprites-Api-Version: 2026-12-01')
jq -e --arg name "$sprite" '.name == $name and .backend == "sprites_2"' <<<"$metadata" >/dev/null || {
  echo "Se requiere un Sprite existente de generación 2. No se subieron archivos." >&2
  exit 1
}
# Abort before uploading anything if Fly does not report a private URL.
auth=$(fly sprites url "${target[@]}")
grep -Eq '^Auth: +sprite[[:space:]]*$' <<<"$auth" || { echo "Se requiere URL privada"; exit 1; }
dest=/home/sprite/undilly
COPYFILE_DISABLE=1 tar --no-xattrs -czf - package.json package-lock.json public/*.js public/*.html public/*.css public/*.svg src/*.js src/locales/*.json src/prompts/*.json scripts/check.js |
  fly sprites exec "${target[@]}" --stdin --no-port-forward -- sh -ec "mkdir -p $dest; cd $dest; tar -xzf -; npm ci --ignore-scripts --no-audit --no-fund --omit=dev"
fly sprites services register "${target[@]}" http --cwd "$dest" --port 8080 --env SPRITE_VERSION=2 --env PORT=8080 --env "UNDILLY_VOICE=$voice" --env "UNDILLY_AVATAR=$avatar" -- node "$dest/src/server.js"
# Re-registering an unchanged service may keep the previous Node process alive.
fly sprites services restart "${target[@]}" http --yes
remote sh -ec 'curl --retry 4 --retry-connrefused -fsS http://127.0.0.1:8080/healthz; curl -fsS -H "X-Undilly: 1" http://127.0.0.1:8080/api/state | jq -e ".info | select(.sprite == \"2\" and .status == \"ready\")"'
echo "$auth"
