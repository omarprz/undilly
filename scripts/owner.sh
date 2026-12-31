#!/usr/bin/env bash
set -euo pipefail
echo 'En Ajustes, abre «Acceder a mi espacio anterior». El código es de un solo uso y vence en 5 minutos. No lo compartas.'
if [[ ${1:-} == --local ]]; then
  node --input-type=module -e 'import {issueCode} from "./src/spaces.js";console.log(issueCode(process.env.UNDILLY_DATA || ".data"))'
else
  fly sprites exec -o "${FLY_ORG:-personal}" -s "${SPRITE_NAME:-undilly}" --no-port-forward -- node --input-type=module -e 'import {issueCode} from "/home/sprite/undilly/src/spaces.js";console.log(issueCode("/home/sprite/undilly/.data"))'
fi
