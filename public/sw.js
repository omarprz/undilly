self.addEventListener('push', (e) => {
  const { id, at, count } = e.data.json()
  e.waitUntil(
    (async () => {
      // The browser may have replaced its cookie since it registered for push.
      const response = await fetch('/api/reminder', {
        headers: { 'X-Undilly': '1', 'X-Undilly-Reminder': id },
        cache: 'no-store',
        redirect: 'error',
      }).catch(() => null)
      if (!response?.ok || !(await response.json()).enabled) return
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const tab of tabs) tab.postMessage({ id, at })
      await self.registration.showNotification('Undilly', {
        body:
          count > 1
            ? '¿Cómo van tus tareas? Tienes pendientes por revisar.'
            : '¿Cómo va tu tarea? Cuéntame si ya terminaste o necesitas más tiempo.',
        tag: 'undilly-check',
        data: { id },
        icon: '/logo.svg',
      })
    })(),
  )
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      if (tabs[0]) {
        await tabs[0].focus()
        tabs[0].postMessage({ open: e.notification.data.id })
      } else await self.clients.openWindow('/?review=' + encodeURIComponent(e.notification.data.id))
    })(),
  )
})
