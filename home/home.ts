import '@fontsource-variable/onest'
import './home.css'
import * as THREE from 'three'
import bot from './blocs/bot.webp'
import chat from './blocs/chat.webp'
import membres from './blocs/membres.webp'
import rail from './blocs/rail.webp'
import salons from './blocs/salons.webp'
import vocal from './blocs/vocal.webp'

/** The home page: the logo, then the app in separate blocks of glass that come together while scrolling. */

void fetch('/version.json').then((r) => r.json()).then(({ version, pc }) => {
  const mo = pc ? ` · ${(pc.size / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo` : ''
  document.querySelector('[data-version]')!.textContent = `Version ${version}${mo} · Windows 10 et 11 · gratuit`
}).catch(() => {})

const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
const smooth = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (6 * t - 15) + 10) }
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

function start(): void {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60)

  // The studio that the metal and the glass reflect: soft lamps in the dark.
  const studio = new THREE.Scene()
  studio.background = new THREE.Color(0x050506)
  const lamp = (x: number, y: number, z: number, w: number, h: number, power: number, tone = 0xffffff): void => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tone).multiplyScalar(power), side: THREE.DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    studio.add(m)
  }
  lamp(0, 8, 4, 10, 4, 9)
  lamp(-8, 1.5, 5, 3.4, 9, 6)
  lamp(8, 2, 5, 3, 6, 4, 0xdfe8ff)
  lamp(3, -8, 4, 8, 1, 1.6, 0xf2f4ff)
  lamp(2.5, 3.5, 11, 9, 2.2, 1.5)
  lamp(-3, -3, 11, 7, 1.6, 0.7)
  const maker = new THREE.PMREMGenerator(renderer)
  scene.environment = maker.fromScene(studio, 0.025).texture

  /* The logo, from the same lines as the icon */
  const at = (x: number, y: number): THREE.Vector2 => new THREE.Vector2((x - 463) / 100, (486 - y) / 100)
  const line = (...p: [number, number][]): THREE.Shape => new THREE.Shape(p.map(([x, y]) => at(x, y)))
  const shapes = [
    line([425, 373], [566, 373], [523, 418], [441, 418], [370, 485.5], [441, 553], [523, 553], [566, 599], [425, 599], [313, 485.5]),
    line([522, 451], [613, 451], [556, 518], [465, 518])
  ]
  const metal = new THREE.MeshPhysicalMaterial({ color: 0xe2e4ea, metalness: 1, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.25 })
  const logo = new THREE.Group()
  const parts = shapes.map((shape, i) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.055, bevelSegments: 5, curveSegments: 4 })
    g.translate(0, 0, -0.17)
    const m = new THREE.Mesh(g, metal)
    m.position.z = i ? 0.22 : 0
    logo.add(m)
    return m
  })
  scene.add(logo)

  /* The blocks: as in the app, 1440 x 860, gaps of 12 */
  const U = 1 / 170
  const loader = new THREE.TextureLoader()
  const picture = (url: string): THREE.Texture => {
    const t = loader.load(url, () => { dirty = true })
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = renderer.capabilities.getMaxAnisotropy()
    return t
  }
  const light = innerWidth < 760
  const glass = light
    ? new THREE.MeshPhysicalMaterial({ color: 0x0c0d10, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.68, envMapIntensity: 0.6 })
    : new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, thickness: 0.55, ior: 1.32, roughness: 0.02, attenuationColor: new THREE.Color(0x24262d), attenuationDistance: 0.62, envMapIntensity: 0.3, specularIntensity: 0.5 })
  const app = new THREE.Group()
  // x, y, width, height, then where each one waits before the app is put together.
  const plan: [string, number, number, number, number, [number, number, number], [number, number, number]][] = [
    [rail, 12, 12, 68, 836, [-3.4, 1.2, 2.2], [0.3, 0.9, 0.15]],
    [salons, 92, 12, 252, 764, [-3.2, -1.6, -1.6], [-0.25, 0.7, -0.12]],
    [bot, 92, 788, 252, 60, [-1.6, -2.4, 2.6], [0.5, -0.3, 0.2]],
    [chat, 356, 12, 814, 836, [1.4, 1.3, -3.6], [0.12, -0.5, 0.06]],
    [membres, 1182, 12, 246, 836, [3.6, -0.6, 1.8], [-0.2, -0.9, -0.1]]
  ]
  const blocks = plan.map(([url, x, y, w, h, away, turn]) => {
    const g = new THREE.Group()
    const [gw, gh] = [w * U, h * U]
    const r = Math.min(24 * U, gw / 2 - 0.001, gh / 2 - 0.001)
    const shape = new THREE.Shape()
    const [L, B] = [-gw / 2, -gh / 2]
    shape.moveTo(L + r, B).lineTo(L + gw - r, B).absarc(L + gw - r, B + r, r, -Math.PI / 2, 0, false).lineTo(L + gw, B + gh - r).absarc(L + gw - r, B + gh - r, r, 0, Math.PI / 2, false).lineTo(L + r, B + gh).absarc(L + r, B + gh - r, r, Math.PI / 2, Math.PI, false).lineTo(L, B + r).absarc(L + r, B + r, r, Math.PI, Math.PI * 1.5, false)
    const body = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelOffset: -0.03, bevelSegments: 5, curveSegments: 14 })
    g.add(new THREE.Mesh(body, glass))
    const face = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), new THREE.MeshBasicMaterial({ map: picture(url), transparent: true, toneMapped: false, depthWrite: false }))
    face.position.z = 0.142
    face.renderOrder = 2
    g.add(face)
    const home = new THREE.Vector3((x + w / 2 - 720) * U, (430 - y - h / 2) * U, 0)
    app.add(g)
    return { g, face, home, away: new THREE.Vector3(...away), turn: new THREE.Euler(...turn) }
  })
  // The conversation gives way to the call.
  const call = new THREE.Mesh(blocks[3].face.geometry, new THREE.MeshBasicMaterial({ map: picture(vocal), transparent: true, opacity: 0, toneMapped: false, depthWrite: false }))
  call.position.z = 0.144
  call.renderOrder = 3
  blocks[3].g.add(call)
  scene.add(app)

  // The desktop behind the glass: an evening over the sea.
  const paint = document.createElement('canvas')
  paint.width = 2048
  paint.height = 1280
  const pen = paint.getContext('2d')!
  const fill = (tones: string[], y0: number, y1: number): CanvasGradient => {
    const g = pen.createLinearGradient(0, y0, 0, y1)
    tones.forEach((t, n) => g.addColorStop(n / (tones.length - 1), t))
    return g
  }
  pen.fillStyle = fill(['#16324f', '#3a6a86', '#e39a6b', '#f7c987'], 0, 760)
  pen.fillRect(0, 0, 2048, 1280)
  pen.fillStyle = '#fff0c4'
  pen.beginPath()
  pen.arc(1290, 560, 128, 0, 7)
  pen.fill()
  pen.fillStyle = fill(['#e7a878', '#2d6a80', '#0f2f45'], 740, 1280)
  pen.fillRect(0, 740, 2048, 540)
  pen.fillStyle = 'rgb(255 236 190 / .55)'
  for (let n = 0; n < 26; n++) pen.fillRect(1290 - (120 - n * 2.5) + Math.sin(n * 2.1) * 34, 756 + n * 19, 240 - n * 5, 6)
  const ridge = (tones: string[], base: number, tall: number, from: number, to: number, seed: number): void => {
    pen.fillStyle = fill(tones, base - tall, base + 160)
    pen.beginPath()
    pen.moveTo(from, 1280)
    for (let x = from; x <= to; x += 8) {
      const u = (x - from) / (to - from)
      pen.lineTo(x, base - Math.sin(u * Math.PI) ** 0.8 * tall * (0.72 + 0.2 * Math.sin(u * 9 + seed) + 0.08 * Math.sin(u * 31 + seed * 3)))
    }
    pen.lineTo(to, 1280)
    pen.fill()
  }
  ridge(['#8b5a6b', '#a8707a'], 748, 250, -300, 1000, 1)
  ridge(['#5c4a66', '#75566c'], 752, 210, 1420, 2500, 4)
  ridge(['#2b4a5c', '#1b3344'], 900, 330, -500, 760, 2)
  ridge(['#1b3a34', '#0c1d1d'], 1190, 420, -400, 1150, 5)
  ridge(['#17322f', '#0a1719'], 1230, 380, 1250, 2700, 3)
  const evening = new THREE.CanvasTexture(paint)
  evening.colorSpace = THREE.SRGBColorSpace
  evening.anisotropy = 8
  const view = new THREE.Shape()
  const [vw, vh, vr] = [11.4, 7.1, 0.34]
  view.moveTo(-vw / 2 + vr, -vh / 2).lineTo(vw / 2 - vr, -vh / 2).absarc(vw / 2 - vr, -vh / 2 + vr, vr, -Math.PI / 2, 0, false).lineTo(vw / 2, vh / 2 - vr).absarc(vw / 2 - vr, vh / 2 - vr, vr, 0, Math.PI / 2, false).lineTo(-vw / 2 + vr, vh / 2).absarc(-vw / 2 + vr, vh / 2 - vr, vr, Math.PI / 2, Math.PI, false).lineTo(-vw / 2, -vh / 2 + vr).absarc(-vw / 2 + vr, -vh / 2 + vr, vr, Math.PI, Math.PI * 1.5, false)
  const sheet = new THREE.ShapeGeometry(view, 12)
  const uv = sheet.attributes.uv
  for (let n = 0; n < uv.count; n++) uv.setXY(n, uv.getX(n) / vw + 0.5, uv.getY(n) / vh + 0.5)
  const desk = new THREE.Mesh(sheet, new THREE.MeshBasicMaterial({ map: evening, toneMapped: false }))
  app.add(desk)

  let dirty = true
  let wide = true
  const size = (): void => {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight]
    wide = w > h * 1.05 && w > 760
    renderer.setPixelRatio(Math.min(devicePixelRatio, w > 1900 ? 1.25 : 1.75))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    dirty = true
  }
  addEventListener('resize', size)
  size()

  const [blocsAt, vocalAt, plainAt, lastAt] = ['#blocs', '#vocal', '#plugins', '.last'].map((s) => document.querySelector<HTMLElement>(s)!)
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 }
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { pointer.x = e.clientX / innerWidth - 0.5; pointer.y = e.clientY / innerHeight - 0.5 } })
  let place = scrollY
  const away = new THREE.Vector3()

  const draw = (now: number): void => {
    const H = innerHeight
    place = still ? scrollY : mix(place, scrollY, 0.11)
    pointer.sx = mix(pointer.sx, pointer.x, 0.06)
    pointer.sy = mix(pointer.sy, pointer.y, 0.06)
    const time = still ? 0 : now / 1000
    // 0 → 1: the blocks arrive, the call opens, the logo comes back.
    const come = smooth((place - H * 0.25) / (blocsAt.offsetTop + H * 0.35 - H * 0.25))
    const near = smooth((place - (vocalAt.offsetTop - H * 0.75)) / (H * 0.85))
    const end = smooth((place - (lastAt.offsetTop - H * 0.9)) / (H * 0.8))
    const covered = place > plainAt.offsetTop && place < lastAt.offsetTop - H
    if (covered) return

    camera.position.set(pointer.sx * 0.9, -pointer.sy * 0.6, wide ? 11 : 15)
    camera.lookAt(0, 0, 0)

    // Logo: beside the words, then behind the app, then alone in the middle.
    const back = end > 0 ? 1 - end : smooth(come * 1.7)
    const big = wide ? 1.12 : 0.86
    logo.position.set(end > 0 ? 0 : mix(wide ? 2.35 : 0, 0, back), end > 0 ? mix(3, wide ? 1.05 : 1.6, end) : mix(wide ? 0.05 : 2.25, -0.6, back), mix(0, -7, back))
    logo.scale.setScalar(end > 0 ? big * mix(0.6, 0.9, end) : mix(big, 1.25, back))
    logo.rotation.set(0.12 + pointer.sy * 0.5 + Math.sin(time * 0.5) * 0.05, -0.5 + pointer.sx * 0.9 + Math.sin(time * 0.37) * 0.22 + (end > 0 ? 0.45 : come * 1.1), 0.03)
    parts[1].position.z = 0.22 + Math.sin(time * 0.9) * 0.05

    app.visible = come > 0.002 && end < 0.4
    if (app.visible) {
      const fit = wide ? 1 : 0.62
      app.scale.setScalar(fit * mix(0.82, wide ? 1.05 : 1.5, near) * (wide ? 0.88 : 1.1))
      app.position.set(mix(0, wide ? 1.75 : -0.05, near), mix(wide ? -1.2 : -0.9, wide ? 0.25 : 1.3, near), mix(0, 1, near))
      app.rotation.set(mix(-0.32, 0, near) + pointer.sy * 0.12, mix(0.34 * (1 - come) + 0.16, -0.22, near) + pointer.sx * 0.22, 0)
      blocks.forEach((b, i) => {
        const t = smooth(come * 1.35 - i * 0.07)
        // Near the call, the others step back.
        const aside = i === 3 ? 0 : smooth(near * 1.6)
        away.copy(b.away).multiplyScalar(1 - t)
        b.g.position.copy(b.home).add(away)
        b.g.position.z += aside * -1.1 + (i === 3 ? near * 0.45 : 0) + Math.sin(time * 0.7 + i * 1.7) * 0.035
        b.g.position.x += aside * (i === 4 ? 1.1 : -0.5)
        b.g.rotation.set(b.turn.x * (1 - t), b.turn.y * (1 - t), b.turn.z * (1 - t));
        (b.face.material as THREE.MeshBasicMaterial).opacity = i === 3 ? t * (1 - near) : t * (1 - aside)
        b.g.visible = t > 0.001 && aside < 0.99
        b.g.scale.setScalar(mix(0.5, 1, t) * (1 - aside * 0.5))
      });
      call.material.opacity = near
      // The desktop rises behind the blocks, then dims to leave the call alone.
      const up = smooth(come * 1.5)
      desk.position.set(0, mix(-7, 0, up), mix(-2.6, -0.95, up))
      desk.rotation.x = mix(-0.7, 0, up);
      (desk.material as THREE.MeshBasicMaterial).color.setScalar(mix(1, 0.2, near))
    }
    renderer.render(scene, camera)
  }
  renderer.setAnimationLoop((now) => {
    if (document.hidden) return
    if (still && !dirty && place === scrollY) return
    dirty = false
    draw(now)
  })
}

try {
  start()
} catch {
  // No 3D here: the page keeps its words and its dark light.
  canvas.classList.add('off')
}
