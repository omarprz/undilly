#!/usr/bin/env bash
# Administrative command run locally with the owner's authenticated Fly CLI.
set -euo pipefail
org=${FLY_ORG:-personal}
sprite=${SPRITE_NAME:-undilly}
target=(-o "$org" -s "$sprite")
remote() { fly sprites exec "${target[@]}" --no-port-forward -- "$@"; }
read_budget() {
  remote curl -fsS --retry 4 --retry-connrefused -H 'X-Undilly: 1' http://127.0.0.1:8080/api/budget
}
budget=$(read_budget)
used=$(jq -er '.used | select(type=="number" and .>=0 and .==floor)' <<<"$budget")
printf 'Sprite %s / %s\n' "$org" "$sprite"
jq -r '"Voz usada · \(.used) de \(.limit) caracteres. Quedan \(.remaining)."' <<<"$budget"
if [[ ${1:-} == --consultar || $used == 0 ]]; then exit 0; fi
echo 'El servicio se pausará brevemente. Volver a generar voz puede consumir más créditos.'
printf 'Para poner el consumo de todo el espacio en cero escribe REINICIAR: '
if ! read -r answer || [[ "$answer" != REINICIAR ]]; then
  echo 'Sin cambios.'
  exit 0
fi
start_http() { fly sprites services start "${target[@]}" http --yes; }
trap start_http EXIT
fly sprites services stop "${target[@]}" http --yes
remote node -e '
  const fs = require("node:fs")
  const file="/home/sprite/undilly/.data/voice-usage.json"
  const current=JSON.parse(fs.readFileSync(file,"utf8"))
  if(current.used!==Number(process.argv[1])) throw Error("El consumo cambió. Revisa el contador antes de intentarlo de nuevo.")
  fs.writeFileSync(file+".tmp",JSON.stringify({used:0}),{mode:0o600})
  fs.renameSync(file+".tmp",file)
' "$used"
start_http
trap - EXIT
read_budget | jq -e 'select(.used==0)'
echo 'Contador reiniciado. Recarga la página de Undilly.'
