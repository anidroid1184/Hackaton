import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { skyColors } from './FleetMap'
import type { Plant } from './sim/fleet'
import { shadeFor, type Reading } from './sim/plant'
import { rng } from './sim/random'
import { sunAt } from './sim/sky'

const PW = 1.13
const PH = 2.28
const GAP = 0.06

export interface Look {
  day: number
  minute: number
  reading: Reading
  /** Índice global del string elegido. */
  selected: number
  /** Strings con alerta activa. */
  alarmed: Set<number>
  dirty: boolean
  /** String con sombra, o -1. */
  shaded: number
}

/** Textura de una celda monocristalina repetida: líneas finas sobre azul. */
function panelTexture(): THREE.Texture {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 256 })
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, 128, 256)
  g.fillStyle = '#c3c9d4'
  for (let x = 0; x <= 6; x++) g.fillRect(4 + x * 20 - 0.5, 0, 1.5, 256)
  for (let y = 0; y <= 12; y++) g.fillRect(0, 4 + y * 20.7 - 0.5, 128, y === 6 ? 4 : 1.5)
  g.strokeStyle = '#eef1f5'
  g.lineWidth = 6
  g.strokeRect(0, 0, 128, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export class PlantScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(38, 1, 0.5, 600)
  private controls: OrbitControls
  private sun = new THREE.DirectionalLight('#fff', 3)
  private ambient = new THREE.HemisphereLight('#cfe0ff', '#8a9a6a', 1.2)
  private panels: THREE.InstancedMesh
  private frames: THREE.LineSegments
  private tree = new THREE.Group()
  private leds: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = []
  private pulses: { mesh: THREE.Mesh; path: THREE.CatmullRomCurve3; string: number; at: number }[] = []
  private ball: THREE.Mesh
  private reading?: Reading
  private frame = 0
  private stamp = 0
  private count: number
  private rowCenters: THREE.Vector3[] = []
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches
  private visible = true
  private io: IntersectionObserver
  private down = { x: 0, y: 0 }
  private dispose3: { dispose(): void }[] = []
  private ro: ResizeObserver

  constructor(private canvas: HTMLCanvasElement, private plant: Plant, private onPick: (string: number) => void) {
    const p = plant
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping

    const strings = p.inverters * p.strings
    const micro = p.modules === 1
    const cols = micro ? 4 : p.modules
    const rows = micro ? Math.ceil(strings / 4) : strings
    this.count = strings * p.modules
    const w = cols * (PW + GAP)
    const d = rows * (PH + 0.14)
    const house = p.kind === 'Casa'
    const over = house ? 1.1 : 1.8
    const wall = house ? 3 : 6

    const mat = (color: string, rough = 0.9) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough })
      this.dispose3.push(m)
      return m
    }
    const box = (x: number, y: number, z: number, m: THREE.Material) => {
      const g = new THREE.BoxGeometry(x, y, z)
      this.dispose3.push(g)
      const mesh = new THREE.Mesh(g, m)
      mesh.castShadow = mesh.receiveShadow = true
      return mesh
    }

    // Suelo. Norte = −z, oriente = +x.
    const groundGeo = new THREE.CircleGeometry(260, 48)
    this.dispose3.push(groundGeo)
    const ground = new THREE.Mesh(groundGeo, mat('#86a65a', 1))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    this.scene.add(ground)

    // Paisaje: lomas al fondo, árboles y la entrada.
    const hill = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2)
    const crown = new THREE.IcosahedronGeometry(1, 1)
    const stem = new THREE.CylinderGeometry(0.12, 0.18, 1, 6)
    this.dispose3.push(hill, crown, stem)
    const greens = ['#5d8a4a', '#6f9a52', '#4f7d4b'].map((c) => mat(c, 1))
    const bark = mat('#6b4a2e')
    const spread = Math.max(w, d) * 0.62 + 7
    const r = rng(p.id)
    for (let k = 0; k < 16; k++) {
      const angle = (k / 16) * Math.PI * 2 + r() * 0.3
      const mound = new THREE.Mesh(hill, greens[k % 3])
      mound.position.set(Math.cos(angle) * 170, -2, Math.sin(angle) * 170)
      mound.scale.set(38 + r() * 30, 12 + r() * 22, 38 + r() * 30)
      this.scene.add(mound)
    }
    for (let k = 0; k < 34; k++) {
      const angle = r() * Math.PI * 2
      const dist = spread + 4 + r() * 42
      const size = 1.3 + r() * 1.5
      // Se deja libre el lado desde donde mira la cámara.
      if (angle > 0.05 && angle < 1.9) continue
      const top = new THREE.Mesh(crown, greens[k % 3])
      top.position.set(Math.cos(angle) * dist, size * 1.7, Math.sin(angle) * dist)
      top.scale.set(size, size * 1.25, size)
      top.castShadow = true
      const foot = new THREE.Mesh(stem, bark)
      foot.position.set(top.position.x, size * 0.45, top.position.z)
      foot.scale.y = size
      this.scene.add(top, foot)
    }
    const road = box(house ? 2.2 : 7, 0.06, 90, mat(house ? '#cdbf9f' : '#8d9299'))
    road.position.set(-(w + over * 2) / 4, 0.02, d / 2 + 45)
    road.castShadow = false
    this.scene.add(road)

    // Edificio con techo inclinado al sur.
    const rise = Math.sin(p.tilt) * (d + over * 2)
    const run = Math.cos(p.tilt) * (d + over * 2)
    const bw = w + over * 2
    const shape = new THREE.Shape([
      new THREE.Vector2(-run / 2, 0), new THREE.Vector2(run / 2, 0),
      new THREE.Vector2(run / 2, wall), new THREE.Vector2(-run / 2, wall + rise),
    ])
    const body = new THREE.ExtrudeGeometry(shape, { depth: bw, bevelEnabled: false })
    this.dispose3.push(body)
    const building = new THREE.Mesh(body, mat(house ? '#f3ead8' : '#e9ecef'))
    building.rotation.y = -Math.PI / 2
    building.position.x = bw / 2
    building.castShadow = building.receiveShadow = true
    this.scene.add(building)

    const roof = new THREE.Group()
    roof.position.set(0, wall + rise / 2, 0)
    roof.rotation.x = p.tilt
    this.scene.add(roof)
    const sheet = box(bw + 0.8, 0.18, d + over * 2 + 0.8, mat(house ? '#b4532f' : '#aeb6bf', 0.7))
    sheet.position.y = 0.05
    roof.add(sheet)

    // Puerta y ventanas al sur, para dar escala.
    const south = run / 2 + 0.03
    const door = box(house ? 1 : 4, house ? 2.1 : 4.2, 0.1, mat(house ? '#6b3f26' : '#1740d6'))
    door.position.set(-bw / 4, (house ? 2.1 : 4.2) / 2, south)
    this.scene.add(door)
    const glass = mat('#2b3a55', 0.25)
    for (let k = 0; k < (house ? 2 : 4); k++) {
      const win = box(house ? 1.3 : 1.8, house ? 1 : 1.1, 0.08, glass)
      win.position.set(-bw / 4 + (house ? 2.4 : 4.4) + k * (house ? 2 : 2.7), house ? 1.6 : 3.6, south)
      if (win.position.x < bw / 2 - 1.2) this.scene.add(win)
    }

    // Paneles: una fila por string.
    const geo = new THREE.BoxGeometry(PW, 0.05, PH)
    const tex = panelTexture()
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.28, metalness: 0.15 })
    this.dispose3.push(geo, tex, top)
    this.panels = new THREE.InstancedMesh(geo, top, this.count)
    this.panels.castShadow = this.panels.receiveShadow = true
    const m = new THREE.Matrix4()
    for (let n = 0; n < this.count; n++) {
      const row = Math.floor(n / cols)
      const x = ((n % cols) - (cols - 1) / 2) * (PW + GAP)
      const z = (row - (rows - 1) / 2) * (PH + 0.14)
      this.panels.setMatrixAt(n, m.makeTranslation(x, 0.3, z))
      this.panels.setColorAt(n, new THREE.Color('#12308f'))
      if (micro) this.rowCenters[n] = new THREE.Vector3(x, 0.36, z)
      else this.rowCenters[row] = new THREE.Vector3(0, 0.36, z)
    }
    roof.add(this.panels)

    const outline = new THREE.BufferGeometry()
    const a = (micro ? PW : w) / 2 + 0.05
    const b = PH / 2 + 0.05
    outline.setAttribute('position', new THREE.Float32BufferAttribute([-a, 0, -b, a, 0, -b, a, 0, -b, a, 0, b, a, 0, b, -a, 0, b, -a, 0, b, -a, 0, -b], 3))
    const line = new THREE.LineBasicMaterial({ color: '#ffd21f' })
    this.dispose3.push(outline, line)
    this.frames = new THREE.LineSegments(outline, line)
    roof.add(this.frames)

    // Inversores en la pared oriental, con sus cables y pulsos de corriente.
    const wire = mat('#22262e')
    const unit = mat('#f7f8fa', 0.5)
    const dot = new THREE.SphereGeometry(house ? 0.1 : 0.17, 10, 8)
    const glow = new THREE.MeshBasicMaterial({ color: '#ffd21f' })
    this.dispose3.push(dot, glow)
    const size = house ? 0.55 : 1.1
    for (let n = 0; n < p.inverters; n++) {
      const z = (n - (p.inverters - 1) / 2) * size * 1.75
      const pos = new THREE.Vector3(bw / 2 + 0.16, house ? 1.5 : 2.4, z)
      const cabinet = box(0.28, size * 1.2, size, unit)
      cabinet.position.copy(pos)
      this.scene.add(cabinet)
      const g = new THREE.BoxGeometry(0.04, size * 0.22, size * 0.7)
      const ledMat = new THREE.MeshBasicMaterial({ color: '#1fb155' })
      this.dispose3.push(g, ledMat)
      const led = new THREE.Mesh(g, ledMat)
      led.position.set(pos.x + 0.16, pos.y + size * 0.3, z)
      this.leds.push(led)
      this.scene.add(led)
      for (let s = 0; s < p.strings; s++) {
        const k = n * p.strings + s
        const c = this.rowCenters[k]
        const from = roof.localToWorld(new THREE.Vector3(micro ? c.x : w / 2, 0.34, c.z))
        const edge = roof.localToWorld(new THREE.Vector3(bw / 2 + 0.5, 0.3, c.z))
        const path = new THREE.CatmullRomCurve3(
          [from, edge, new THREE.Vector3(bw / 2 + 0.2, pos.y + size * 1.3, (edge.z + z) / 2), new THREE.Vector3(pos.x, pos.y + size * 0.6, z + (s - (p.strings - 1) / 2) * 0.12)], false, 'catmullrom', 0.1,
        )
        const tube = new THREE.TubeGeometry(path, 24, house ? 0.025 : 0.05, 5)
        this.dispose3.push(tube)
        this.scene.add(new THREE.Mesh(tube, wire))
        for (let q = 0; q < 2; q++) {
          const mesh = new THREE.Mesh(dot, glow)
          this.scene.add(mesh)
          this.pulses.push({ mesh, path, string: k, at: q / 2 })
        }
      }
    }

    // Árbol que aparece cuando hay sombra.
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 1, 8)
    const leafGeo = new THREE.IcosahedronGeometry(1, 1)
    this.dispose3.push(trunkGeo, leafGeo)
    const trunk = new THREE.Mesh(trunkGeo, mat('#6b4a2e'))
    const leaves = mat('#2f7d3a')
    trunk.castShadow = true
    trunk.scale.y = wall + 4
    trunk.position.y = (wall + 4) / 2
    this.tree.add(trunk)
    for (const [x, y, z, r] of [[0, wall + 5, 0, 2.3], [1.3, wall + 4, 0.8, 1.6], [-1.2, wall + 4.2, -0.7, 1.7]]) {
      const l = new THREE.Mesh(leafGeo, leaves)
      l.position.set(x, y, z)
      l.scale.setScalar(r)
      l.castShadow = true
      this.tree.add(l)
    }
    this.scene.add(this.tree)

    const ballGeo = new THREE.SphereGeometry(5, 24, 16)
    const ballMat = new THREE.MeshBasicMaterial({ color: '#fff3b0', toneMapped: false })
    this.dispose3.push(ballGeo, ballMat)
    this.ball = new THREE.Mesh(ballGeo, ballMat)
    this.scene.add(this.ball, this.sun, this.sun.target, this.ambient)

    const reach = Math.max(bw, run) * 0.75 + 4
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.05
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 260 })

    const far = Math.max(bw * 1.15, run * 1.3) + 8
    this.camera.position.set(far * 0.66, wall + far * 0.42, far * 0.84)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.target.set(0, wall * 0.75, 0)
    this.controls.enablePan = false
    this.controls.enableZoom = false
    this.controls.enableDamping = true
    this.controls.minPolarAngle = 0.25
    this.controls.maxPolarAngle = 1.45
    // En el celular, el dedo hacia los lados gira y hacia arriba baja la página.
    canvas.style.touchAction = 'pan-y'

    canvas.addEventListener('pointerdown', this.onDown)
    canvas.addEventListener('pointerup', this.onUp)
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(canvas.parentElement!)
    this.io = new IntersectionObserver(([e]) => (this.visible = e.isIntersecting))
    this.io.observe(canvas)
    this.resize()
    this.frame = requestAnimationFrame(this.loop)
  }

  zoom(k: number) {
    const v = this.camera.position.clone().sub(this.controls.target)
    const d = v.length() * k
    if (d > 9 && d < 120) this.camera.position.copy(this.controls.target).add(v.multiplyScalar(k))
  }

  update(look: Look) {
    const { reading: r, day, minute } = look
    const p = this.plant
    this.reading = r
    const s = sunAt(day, minute, p.lat, p.lon)
    const dir = new THREE.Vector3(Math.sin(s.azimuth) * Math.cos(s.elevation), Math.sin(s.elevation), -Math.cos(s.azimuth) * Math.cos(s.elevation))
    this.sun.position.copy(dir).multiplyScalar(110)
    this.ball.position.copy(dir).multiplyScalar(190)
    const clear = Math.min(1, r.g / Math.max(60, 1000 * Math.sin(Math.max(0.02, s.elevation))))
    const up = Math.max(0, Math.min(1, s.elevation / 0.35))
    this.sun.intensity = 3.4 * up * (0.25 + 0.75 * clear)
    this.sun.color.set(new THREE.Color('#ff9a52').lerp(new THREE.Color('#fff6e4'), up))
    this.ambient.intensity = 0.45 + up * (1 + 0.5 * (1 - clear))
    const { sky } = skyColors(s.elevation)
    const grey = new THREE.Color(`rgb(${sky.join(',')})`).lerp(new THREE.Color('#aebccd'), (1 - clear) * 0.7 * up).lerp(new THREE.Color('#9fd0ff'), 0.25 * up)
    this.scene.background = grey
    this.scene.fog = new THREE.Fog(grey, 110, 250)

    const full = Math.max(0.5, r.g / 1000) * 10
    const color = new THREE.Color()
    const darkModules = Math.ceil(shadeFor(p).groups / 3)
    for (let n = 0; n < this.count; n++) {
      const k = Math.floor(n / p.modules)
      const st = r.inverters[Math.floor(k / p.strings)].strings[k % p.strings]
      const out = Math.min(1, st.i / full)
      color.set('#3d4049').lerp(new THREE.Color('#1b3fb8'), out)
      if (look.dirty) color.lerp(new THREE.Color('#a98a5b'), 0.6)
      if (look.alarmed.has(k)) color.lerp(new THREE.Color('#e5281d'), 0.85)
      const place = n % p.modules
      const fromSun = Math.sin(s.azimuth) > 0 ? p.modules - 1 - place : place
      if (k === look.shaded && fromSun < darkModules) color.multiplyScalar(0.22)
      this.panels.setColorAt(n, color)
    }
    this.panels.instanceColor!.needsUpdate = true
    r.inverters.forEach((inv, n) => this.leds[n].material.color.set(!r.online ? '#9aa1ad' : inv.running ? '#1fb155' : '#e5281d'))

    this.frames.position.copy(this.rowCenters[look.selected])

    this.tree.visible = look.shaded >= 0
    if (this.tree.visible) {
      // Se para del lado del sol para que su sombra caiga sobre el string.
      const c = this.rowCenters[look.shaded].clone()
      const side = Math.sin(s.azimuth) > 0 ? 1 : -1
      this.panels.parent!.localToWorld(c)
      const edge = ((p.modules === 1 ? 4 : p.modules) * (PW + GAP)) / 2 + 5
      this.tree.position.set(side * edge, 0, c.z)
    }
  }

  private loop = (now: number) => {
    this.frame = requestAnimationFrame(this.loop)
    const dt = Math.min(0.1, (now - this.stamp) / 1000)
    this.stamp = now
    if (!this.visible) return
    this.controls.update()
    const r = this.reading
    for (const q of this.pulses) {
      const i = r?.inverters[Math.floor(q.string / this.plant.strings)].strings[q.string % this.plant.strings].i ?? 0
      q.mesh.visible = i > 0.3
      if (!q.mesh.visible) continue
      if (!this.still) q.at = (q.at + dt * (0.08 + i * 0.045)) % 1
      q.path.getPointAt(q.at, q.mesh.position)
    }
    this.renderer.render(this.scene, this.camera)
  }

  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY } }
  private onUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 7) return
    const b = this.canvas.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.camera)
    const hit = ray.intersectObject(this.panels)[0]
    if (hit?.instanceId !== undefined) this.onPick(Math.floor(hit.instanceId / this.plant.modules))
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // En pantallas angostas se abre el ángulo para que quepa el techo.
    this.camera.fov = w / h < 1.1 ? 52 : 38
    this.camera.updateProjectionMatrix()
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.ro.disconnect()
    this.io.disconnect()
    this.canvas.removeEventListener('pointerdown', this.onDown)
    this.canvas.removeEventListener('pointerup', this.onUp)
    this.controls.dispose()
    this.panels.dispose()
    this.dispose3.forEach((x) => x.dispose())
    this.renderer.dispose()
  }
}
