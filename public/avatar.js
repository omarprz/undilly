import * as T from '/three.module.min.js'
export function mount(el, face) {
  let current = face.avatar
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  el.replaceChildren(renderer.domElement)
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 30)
  cam.position.set(0, 0.2, 9)
  cam.lookAt(0, 0, 0)
  const observer = new ResizeObserver(() => {
    const w = el.clientWidth,
      h = el.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    const size = Math.max(2.23, (2.03 * h) / w)
    cam.left = (-size * w) / h
    cam.right = -cam.left
    cam.top = size
    cam.bottom = -size
    cam.updateProjectionMatrix()
  })
  observer.observe(el)
  const rig = new T.Group()
  scene.add(rig)
  const sphere = new T.SphereGeometry(1, 52, 40)
  const mat = (color, roughness = 0.65) => new T.MeshStandardMaterial({ color, roughness })
  const milk = mat(current.shell),
    skin = mat(current.body),
    purple = mat(current.headphones),
    black = mat(0x231832, 0.25),
    lime = mat(current.accent),
    pink = mat(0xff8da9)
  const white = new T.MeshBasicMaterial({ color: 0xffffff })
  function add(geo, m, x, y, z, owner = rig) {
    const obj = new T.Mesh(geo, m)
    owner.add(obj)
    obj.position.set(x, y, z)
    return obj
  }
  function ball(m, x, y, z, a, b = a, c = a, owner) {
    const obj = add(sphere, m, x, y, z, owner)
    obj.scale.set(a, b, c)
    return obj
  }
  function curve(m, points, r) {
    return add(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
        32,
        r,
        12,
        false,
      ),
      m,
      0,
      0,
      0,
    )
  }
  const shadow = ball(
    new T.MeshBasicMaterial({ color: 0x48308c, transparent: true, opacity: 0.16 }),
    0,
    -1.54,
    0,
    0.78,
    0.065,
    0.2,
    scene,
  )
  ball(skin, 0, -0.62, 0, 0.68, 0.65, 0.55)
  const head = ball(milk, 0, 0.24, 0, 1.08, 0.99, 0.94)
  const eyes = [],
    arms = [],
    feet = []
  curve(
    purple,
    [
      [-1.13, 0.24, 0],
      [-0.91, 1, 0],
      [0, 1.41, 0],
      [0.91, 1, 0],
      [1.13, 0.24, 0],
    ],
    0.088,
  )
  for (const d of [-1, 1]) {
    ball(purple, d * 1.04, 0.18, 0, 0.18, 0.43, 0.4)
    ball(lime, d * 1.18, 0.18, 0.02, 0.18, 0.39, 0.37)
    ball(milk, d * 1.314, 0.18, 0.075, 0.06, 0.22, 0.21)
    const eye = ball(black, d * 0.37, 0.28, 0.884, 0.098, 0.143, 0.062)
    eyes.push(eye)
    ball(white, -0.26, 0.36, 0.82, 0.24, 0.18, 0.12, eye)
    const cheek = ball(pink, d * 0.565, 0.045, 0.767, 0.14, 0.071, 0.036)
    cheek.rotation.y = d * 0.55
    const arm = ball(milk, d * 0.71, -0.64, 0, 0.18, 0.35, 0.21)
    arms.push(arm)
    const foot = ball(milk, d * 0.33, -1.13, 0.16, 0.234, 0.27, 0.31)
    feet.push(foot)
  }
  ball(purple, 0, -0.83, 0.51, 0.145, 0.145, 0.052)
  ball(lime, 0, -0.82, 0.548, 0.078, 0.078, 0.03)
  const smile = curve(
    black,
    [
      [-0.153, 0.074, 0.929],
      [0, -0.012, 0.916],
      [0.153, 0.074, 0.929],
    ],
    0.026,
  )
  const lip = ball(black, 0, 0.023, 0.925, 0.14, 0.092, 0.034)
  const tongue = ball(pink, 0, -0.015, 0.953, 0.076, 0.03, 0.009)
  scene.add(new T.HemisphereLight(0xfff6f1, 0xb098fb, 1.8))
  const light = new T.DirectionalLight(0xfff7de, 2.05)
  light.position.set(-4, 6, 4)
  scene.add(light)
  const rim = new T.DirectionalLight(0xffebff, 3.4)
  rim.position.set(3, 3, -4)
  scene.add(rim)
  const reduce = matchMedia('(prefers-reduced-motion:reduce)')
  let x = 0,
    y = 0,
    last = 0
  el.onpointermove = (e) => {
    const rect = el.getBoundingClientRect()
    x = (e.clientX - rect.left) / rect.width - 0.5
    y = (e.clientY - rect.top) / rect.height - 0.5
  }
  el.onpointerleave = () => {
    x = y = 0
  }
  let frame
  function loop(ms) {
    frame = requestAnimationFrame(loop)
    if (document.hidden || ms - last < (reduce.matches ? 100 : 32)) return
    last = ms
    if (current.id !== face.avatar.id) {
      current = face.avatar
      milk.color.setHex(current.shell)
      skin.color.setHex(current.body)
      purple.color.setHex(current.headphones)
      lime.color.setHex(current.accent)
    }
    const t = reduce.matches ? 1 : ms / 1000,
      happy = face.mood === 'happy',
      listen = face.mood === 'listening'
    const energy = listen && !reduce.matches ? face.level || 0 : 0
    const bob = Math.sin(t * 2) * 0.075 + energy * 0.065
    lime.emissive.copy(lime.color)
    lime.emissiveIntensity = listen ? 0.3 + energy * 0.8 : 0
    rig.position.y = bob + (happy ? 0.1 : 0)
    shadow.scale.x = 0.8 - bob
    rig.rotation.y = reduce.matches ? 0 : 0.16 * Math.sin(0.95 * t) + x * 0.57
    rig.rotation.x = reduce.matches
      ? 0
      : listen
        ? 0.06 + Math.sin(t * 4) * 0.055 + 0.09 * energy
        : 0.05 * Math.cos(t) + y * 0.36
    rig.rotation.z = listen ? -0.15 + 0.06 * Math.sin(t * 2) : 0.035 * Math.sin(1.4 * t)
    for (let i = 0; i < 2; i++) {
      eyes[i].scale.y = t % 4 < 0.13 ? 0.012 : listen ? 0.164 : 0.143
      arms[i].rotation.z =
        (i ? 1 : -1) *
        (happy ? 2.2 : listen && i === 0 ? 2.6 + energy * 0.22 : 0.52 + 0.22 * Math.cos(t * 2))
      arms[i].position.y = happy ? -0.36 : listen && i === 0 ? -0.26 + energy * 0.07 : -0.64
      arms[i].position.x = (i ? 1 : -1) * (listen && i === 0 ? 1.02 : 0.71)
      feet[i].rotation.x = Math.sin(t * 2 + i * 3) * 0.32
    }
    const letter = face.letter?.toLowerCase()
    const open = face.speaking && !/[bmp\s.,!?]/.test(letter || '')
    smile.visible = !open
    lip.visible = tongue.visible = open
    lip.scale.x = /[ouóú]/.test(letter) ? 0.079 : 0.137
    lip.scale.y = letter ? (/[aáoó]/.test(letter) ? 0.128 : 0.078) : 0.08 + 0.048 * Math.sin(t * 19)
    tongue.scale.x = lip.scale.x * 0.56
    tongue.position.y = 0.023 - lip.scale.y * 0.55
    renderer.render(scene, cam)
  }
  loop(0)
  return () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
    el.onpointermove = el.onpointerleave = null
    const resources = new Set()
    scene.traverse((obj) => {
      if (obj.geometry) resources.add(obj.geometry)
      if (obj.material) resources.add(obj.material)
    })
    for (const resource of resources) resource.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
}
