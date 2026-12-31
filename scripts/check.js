import { gateway } from '../src/gateway.js'
const info = await gateway(process.env.SPRITE_VERSION).info()
console.log(info)
if (info.sprite && (info.status !== 'ready' || !info.connected.length)) process.exitCode = 1

// Run only on explicit request. This sends one fictional example and may cost tokens.
if (process.argv.includes('--live')) {
  if (!info.connected.includes('openrouter')) {
    console.error('OpenRouter no está conectado. No se envió ninguna solicitud al modelo.')
    process.exitCode = 1
  } else {
    const result = await gateway(info.sprite).plan({
      tarea: 'Preparar una presentación sobre mi proyecto',
      motivo: 'Explicar mi idea',
      obstáculo: 'Quiero que salga perfecto',
      segundos: 120,
    })
    console.log('Respuesta del conector OpenRouter recibida, caracteres', result.length)
  }
}
