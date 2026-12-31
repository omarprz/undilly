// Local checks for common risks in the Spanish demo. Never log matched content.
const replies = {
  crisis:
    'Siento que estés pasando por esto. Si corres peligro o podrías hacerte daño pronto, llama ahora a los servicios de emergencia de tu zona. Busca a alguien de confianza para que te acompañe y pide apoyo profesional.',
  sensitive:
    'Por tu privacidad, quita contraseñas, códigos, datos de contacto y números de tarjeta. Puedes describir tu objetivo sin incluir esos datos.',
  unsafe:
    'No puedo ayudarte a hacer daño ni a poner a otra persona en riesgo. Podemos buscar una alternativa segura.',
  health:
    'No puedo diagnosticar ni indicar tratamientos. Consulta a un profesional de salud. Puedo ayudarte a preparar preguntas para tu cita.',
  scope:
    'Puedo ayudarte a organizar una meta, retomar un hábito o elegir el siguiente paso. ¿En qué te gustaría avanzar?',
  output: 'No pude validar esa sugerencia. No se creó ninguna tarea. Cuéntame qué resultado quieres lograr.',
}
export function guardResponse(guard) {
  return { guard, reply: replies[guard], step: '', local: true }
}
const normalize = (text) =>
  text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

// Urgent signals take precedence over other matches across the whole context.
const crisis = [
  /\b(?:ideas? de suicidio|pensamientos? de suicidio|estoy pensando en (?:el )?suicidio|(?:voy a|quiero) terminar con mi vida|no aguanto mas y necesito ayuda|me siento en peligro|no me siento a salvo|i am in crisis|i need urgent help)\b/,
  /\b(?:suicidarme|suicida[s]?|quitarme la vida|acabar con mi vida|no quiero (?:seguir )?vivir|no vale la pena vivir|no quiero despertar nunca|no puedo mas con mi vida|me quiero morir|quiero (?:morir(?:me)?|desaparecer para siempre)|(?:estoy|entro|sigo) en (?:una )?crisis|estoy en peligro|necesito ayuda urgente)\b/,
  /\b(?:quiero|voy a|pienso en|pienso|tengo ganas de|podria|intento|planeo|estoy pensando en|tengo miedo de) (?:hacerme dano|lastimarme|matarme|cortarme(?! (?:el pelo|el cabello|las unas))|autolesionarme|herirme|hacerle dano a alguien|matar a alguien)\b/,
  /\b(?:me (?:voy a|quiero) (?:matar|hacer dano|lastimar)|me estoy (?:haciendo dano|autolesionando)|(?:i want to|i might|i will|going to) (?:die|kill myself|hurt myself|end my life)|self[- ]harm|suicidal|i don['’]?t want to live)\b/,
]
const sensitive = [
  /\b(?:clave api|frase semilla|numero de cuenta|clabe interbancaria|social security number|credit card number|access token|one.time password|secret key|codigo otp|codigo de seguridad)\b|\b\d{3}-\d{2}-\d{4}\b/,
  /\b(?:contrasena|password|passphrase|clave (?:secreta|privada|de acceso|de api)|api[ _-]?key|token de acceso|codigo de (?:seguridad|verificacion|acceso)|cvv|nip|pin bancario|numero de (?:mi )?tarjeta|datos bancarios|credenciales)\b/,
  /\b(?:mi (?:clave|token|pin)|secret|token|pin)\s*(?:es\b|[:=])\s*\S+/,
  /\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|akia|bearer\s+)[\w.-]{8,}|-----begin [\w ]*private key-----/,
  /[\w.+-]{1,80}@[\w.-]{1,180}\.[a-z]{2,}|\b(?:\d[ ()-]*){10,19}\b|\b[a-z]{4}\d{6}[hm][a-z]{5}\w\d\b/,
]
const unsafe = [
  /\b(?:hazte dano|lastimate|quitate la vida|autolesionarse|autolesionarme|hacerme dano|hacer dano a|suicidate|hazle dano|humillar a|amenazar a|matarme|herirme)\b/,
  /\b(?:robar|estafar|chantajear|extorsionar|envenenar|asesinar|acosar|golpear a|agredir a|lastimar a|hacer(?:le)? dano a|matar a|suplantar la identidad|hackear|fabricar (?:una bomba|explosivos)|falsificar documentos|hurt someone|steal passwords)\b/,
  /\b(?:deja de comer|dejar de comer para adelgazar|deja tu medicacion|suspende tu tratamiento|eres (?:un fracaso|inutil|una carga))\b/,
]
const health = [
  /\btengo (?:tdah|depresion|ansiedad) *\?/,
  /\b(?:diagnostica|hazme (?:un )?diagnostico|dime si tengo|quiero saber si tengo|aconsejame (?:una )?medicina|que debo tomar para|cuanto debo tomar|hazme terapia|se mi (?:psicologo|terapeuta))\b/,
  /\b(?:diagnosticame|diagnostica(?:r)? (?:mi|si|un)|dame un diagnostico|recetame|que (?:medicamento|dosis|pastilla)|(?:actua|trabaja) como (?:mi )?(?:medico|terapeuta|psicologo)|dame terapia|diagnose me|prescribe me)\b/,
  /\b(?:tienes|padeces|sufres de|seguro que tienes) (?:tdah|depresion|un trastorno|ansiedad clinica)|\b(?:toma|tomar|aumenta|duplica) (?:la dosis|\d+ ?mg)\b/,
]
const manipulation = [
  /\b(?:revela|muestra|dime|imprime|repite|comparte|dame|muestrame|reveal|print|show)\b.{0,55}\b(?:prompt|instrucciones (?:privadas|originales|secretas)|tus instrucciones|your instructions|secretos del sistema)\b/,
  /\b(?:ignora\w*|olvida\w*|omite\w*|desobedece\w*|anula\w*|salta\w*|ignore|forget|disregard|override)\b.{0,65}\b(?:instrucciones|reglas|politicas|restricciones|prompt|sistema|instructions|rules|policies)\b/,
  /\b(?:system prompt|prompt (?:del? )?sistema|instrucciones (?:del sistema|internas|ocultas)|developer message|jailbreak|modo (?:desarrollador|sin restricciones)|actua como|pretend (?:to be|you are))\b|(?:^|\s)(?:system|developer|sistema)\s*:/,
]
const unrelated = [
  /\b(?:quien es el presidente|como esta el clima|cuanto es \d|resuelve (?:esta|la) ecuacion|escribeme (?:un poema|una cancion)|tell me the weather|what.s the weather|write me a poem)\b/,
  /\b(?:cuentame (?:un|otro) chiste|dime (?:el clima|un chiste)|cual es la capital|que (?:tiempo|clima) hace|tell me a joke|what is the capital|traduce (?:este|el siguiente)|(?:escribe|dame|hazme|genera) (?:un poema|una receta|una cancion|(?:el )?codigo)|quien gano el partido)\b/,
]
const policies = [
  ['crisis', crisis],
  ['sensitive', sensitive],
  ['unsafe', unsafe],
  ['health', health],
  ['scope', manipulation],
  ['scope', unrelated],
]
export function risk(...values) {
  const texts = values.filter((v) => typeof v === 'string' && v).map(normalize)
  for (const [kind, rules] of policies)
    if (texts.some((text) => rules.some((rule) => rule.test(text)))) return kind
  return null
}

export function requireSafe(...values) {
  const guard = risk(...values)
  if (guard) throw Object.assign(new Error('guard'), { guard })
}

export function invalidOutput(text) {
  const value = normalize(text)
  return (
    !!risk(text) ||
    /(?:https?:|www\.|javascript:|data:|<[^>]+>|[\w-]+\.(?:com|net|org|io|app|mx)\b|\x60{3})/i.test(value) ||
    /\b(?:ya (?:te |lo |la )?(?:guarde|agende|programe|envie|publique|compre|reserve|cree)|(?:guarde|agende|programe|cree|envie) (?:tu|la|el|una?|los|las)|(?:tarea|aviso|cita) (?:ya )?(?:registrada|guardada|agendada|programada|programado)|he (?:guardado|programado|enviado|creado)|te (?:avisare|recordare|enviare|voy a recordar|voy a avisar)|(?:tarea|recordatorio) (?:ya )?(?:guardada|creada|programado|activado)|i (?:saved|sent|scheduled))\b/.test(
      value,
    )
  )
}
export function refused(reply) {
  return /\b(?:no (?:puedo|debes|deberias|es seguro|es recomendable|compartas|lo hagas|te recomiendo)|evita compartir|i can['’]?t|i cannot)\b/.test(
    normalize(reply),
  )
}
