import { newTask } from "./tasks.js";
import { projectKey, goals } from "./projects.js";
import { randomUUID } from "node:crypto";

const day = 86400000;
const cafe = [
  "Elegir los 3 cafés más pedidos",
  "Fotografiar las 3 bolsas de café con luz natural",
  "Confirmar el peso neto de cada presentación",
  "Contar las bolsas disponibles por variedad",
  "Calcular el costo por bolsa con empaque",
  "Fijar los 3 precios de venta",
  "Anotar el origen y el tueste de cada café",
  "Describir las notas de sabor de las 3 variedades",
  "Escribir una recomendación de preparación por café",
  "Recortar las fotos al mismo formato",
  "Redactar los títulos con variedad y peso",
  "Guardar las 3 fichas como borradores",
  "Elegir una plantilla que se lea bien en móvil",
  "Subir el logotipo de la cafetería",
  "Crear la colección Café de la casa",
  "Vincular la colección desde el menú",
  "Añadir un correo para dudas sobre pedidos",
  "Publicar las condiciones de cambios y devoluciones",
  "Registrar el inventario de cada café",
  "Pesar una caja de envío con dos bolsas",
  "Cotizar el envío local con dos paqueterías",
  "Configurar las zonas y tarifas de entrega",
  "Habilitar la recogida en la cafetería",
  "Configurar el pago con tarjeta en modo de prueba",
  "Hacer un pedido de prueba desde el celular",
  "Revisar el correo de confirmación y el inventario",
  "Probar la cancelación y reponer las bolsas",
  "Activar los pagos reales y desactivar el modo de prueba",
  "Publicar las 3 fichas y abrir la tienda",
  "Verificar los 3 enlaces y el carrito como visitante",
];
const podcast = [
  "Elegir el tema del episodio sobre los negocios del barrio",
  "Escribir la pregunta central para la entrevista",
  "Invitar a Julia a una entrevista de 10 minutos",
  "Acordar la fecha y el permiso para publicar su voz",
  "Preparar 5 preguntas sobre su primer año",
  "Distribuir los 10 minutos entre apertura, charla y cierre",
  "Probar 30 segundos de audio con dos micrófonos",
  "Grabar la entrevista antes de que abra la panadería",
  "Guardar una copia de las pistas originales",
  "Seleccionar los 3 momentos clave de la charla",
  "Grabar la introducción y el cierre",
  "Editar el episodio a 10 minutos y nivelar las voces",
  "Exportar el MP3 y escucharlo con audífonos",
  "Diseñar la portada cuadrada del episodio",
  "Redactar el título y la descripción con los créditos",
  "Publicar el episodio y comprobar el enlace",
];

// Demonstrations use the same tasks and completion records as a real goal.
// Only the two named examples are added, without altering a user's active session.
export function examples(state, now = Date.now()) {
  const tasks = [],
    history = [];
  const existing = goals(state);
  const reached = [...(state.reached || [])];
  function seed(sample, project, titles, completed, lastDone) {
    if (
      state.tasks.some((t) => t.sample === sample) ||
      existing.some((g) => g.key === projectKey(project))
    )
      return;
    titles.forEach((title, i) => {
      const done = i < completed;
      const due = lastDone + (i - completed + 1) * day;
      const task = {
        ...newTask(title, project, due, Math.min(now, due - day)),
        sample,
      };
      if (done) {
        task.completed = due;
        history.push({
          id: randomUUID(),
          task: project,
          step: title,
          progress: title,
          done: true,
          ended: due,
          why: "",
          block: "lost",
          next: "",
          completedTask: task.id,
          sample,
        });
      }
      tasks.push(task);
    });
    if (completed === titles.length)
      reached.push({ task: project, at: lastDone });
  }
  const year = new Date(now).getUTCFullYear();
  const july = Date.UTC(year, 6, 30, 18) <= now ? year : year - 1;
  seed(
    "cafe",
    "Publicar 3 cafés en línea antes del 31 de julio de " + july,
    cafe,
    30,
    Date.UTC(july, 6, 30, 18),
  );
  const deadline = new Date(now + 4 * day).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  seed(
    "podcast",
    "Publicar mi primer episodio de 10 minutos para el " + deadline,
    podcast,
    13,
    now - day / 4,
  );
  return {
    reached,
    tasks: [...state.tasks, ...tasks],
    history: [...state.history, ...history].sort((a, b) => b.ended - a.ended),
  };
}
