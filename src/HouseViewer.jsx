import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import {
  OrbitControls,
  useGLTF,
  Grid,
  useProgress,
  ContactShadows,
  AdaptiveDpr,
  AdaptiveEvents,
} from '@react-three/drei'
import * as THREE from 'three'
import {
  BASELINE_URLS,
  FLOOR_STEPS,
  LAYERS,
  FLOOR_HEIGHT,
  GROUND_RODU_URL,
  MAX_FLOORS,
  SOOJUSTUS_URLS,
  FASSAAD_VARIANTS,
  TREPIKODA_OFFSETS,
  fassaadVariantById,
  fassaadWall,
} from './config.js'
import { isFloorComplete, stepApplies } from './floorState.js'

const VARIANT_STEPS = FLOOR_STEPS.filter((s) => s.kind === 'variant')
const TOGGLE_STEPS = FLOOR_STEPS.filter((s) => s.kind === 'toggle')
// Toggle steps whose GLB lives in LAYERS with a direct `url`. Others
// (fassaad, katus, trepikoda) resolve GLBs from the chosen fassaad variant
// and render via dedicated code paths.
const LAYER_TOGGLE_STEPS = TOGGLE_STEPS.filter((s) => LAYERS[s.id]?.url)

const configuredScenes = new WeakSet()
const pushBackScenes = new WeakSet()
// pushBack = true applies three.js polygonOffset to this GLB's materials so
// its fragments render slightly in front of coplanar inner layers. Kills
// z-fighting between the exterior shell (fassaad/trepikoda/katus) and the
// layers underneath (karkass/OSB/kips/soojustus) without touching geometry.
function configureScene(scene, pushBack) {
  const seen = pushBack ? pushBackScenes : configuredScenes
  if (seen.has(scene)) return
  scene.traverse((o) => {
    if (!o.isMesh) return
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
    mats.forEach((m) => {
      if ('envMapIntensity' in m) m.envMapIntensity = 0
      ;['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((k) => {
        const t = m[k]
        if (t) t.anisotropy = 4
      })
      if (pushBack) {
        m.polygonOffset = true
        m.polygonOffsetFactor = -1
        m.polygonOffsetUnits = -1
      }
    })
  })
  seen.add(scene)
}

function Model({ url, yOffset = 0, pushBack = false }) {
  const { scene } = useGLTF(url)
  // Side-effect material tweaks run after render, not during, to keep
  // Model's render path pure.
  useEffect(() => {
    configureScene(scene, pushBack)
  }, [scene, pushBack])
  const cloned = useMemo(() => scene.clone(true), [scene])
  if (yOffset === 0) return <primitive object={cloned} />
  return (
    <group position={[0, yOffset, 0]}>
      <primitive object={cloned} />
    </group>
  )
}

function variantEntry(step, floor) {
  const id = floor[step.id]
  if (!id) return null
  return step.variants.find((v) => v.id === id) ?? null
}

function stepCoveredFromAbove(step, floorAbove) {
  // `hideWhenAboveComplete`: the layer is only safe to hide once the next
  // storey is fully built — the fresh frame + slabs above seal this one.
  // `hideWhenAboveHas`: narrower — hide as soon as a specific layer id is
  // placed on the floor above (kept for finer-grained future rules).
  if (step.hideWhenAboveComplete && floorAbove && isFloorComplete(floorAbove)) {
    return true
  }
  if (step.hideWhenAboveHas && floorAbove?.[step.hideWhenAboveHas]) return true
  return false
}

function Floor({ index, floor, floorAbove, collapsed, isSelected, fassaadVariant }) {
  const isGround = index === 0
  const wall = fassaadWall(fassaadVariant, index)
  const trepikodaUrl = fassaadVariant
    ? (isGround ? fassaadVariant.trepikoda1K : fassaadVariant.trepikoda2K)
    : null
  const trepikodaOffset = isGround ? TREPIKODA_OFFSETS.ground : TREPIKODA_OFFSETS.upper
  const katusUrl = fassaadVariant?.katus ?? null
  // The selected floor is the one the user is editing — always render its
  // interior layers (karkass/OSB/soojustus/kips) even if the floor above
  // is complete, so back-editing shows the structure.
  const coveredAbove = (step) => !isSelected && stepCoveredFromAbove(step, floorAbove)
  return (
    <group position={[0, index * FLOOR_HEIGHT, 0]}>
      {floor.trepikoda && trepikodaUrl && (
        <Model url={trepikodaUrl} yOffset={trepikodaOffset} pushBack />
      )}
      {VARIANT_STEPS.map((step) => {
        if (collapsed && step.hideWhenCollapsed) return null
        if (coveredAbove(step)) return null
        const selectedId = floor[step.id]
        if (!selectedId) return null
        // `stacked`: render every variant up to (and including) the selected
        // one so each layer physically adds to the previous (kips kihid).
        if (step.stacked) {
          const idx = step.variants.findIndex((v) => v.id === selectedId)
          if (idx < 0) return null
          return (
            <group key={step.id}>
              {step.variants.slice(0, idx + 1).map((v) => (
                <Model key={v.id} url={v.url} yOffset={v.yOffset ?? 0} />
              ))}
            </group>
          )
        }
        const entry = step.variants.find((v) => v.id === selectedId)
        return entry ? (
          <Model key={step.id} url={entry.url} yOffset={entry.yOffset ?? 0} />
        ) : null
      })}
      {/* Composite soojustus render — one toggle lights up:
          - interior wall wool (puitkarkass only)
          - bathroom wool (always when karkass chosen)
          - exterior facade insulation (always when karkass chosen) */}
      {floor.soojustus && floor.karkass && floor.karkass !== 'CLT' && (
        <Model url={SOOJUSTUS_URLS.wall} />
      )}
      {floor.soojustus && floor.karkass && (
        <Model url={SOOJUSTUS_URLS.bath} />
      )}
      {floor.soojustus && floor.karkass && (
        <Model url={SOOJUSTUS_URLS.fassaad} />
      )}
      {LAYER_TOGGLE_STEPS.map((step) => {
        if (!floor[step.id]) return null
        // Skip layers that don't apply to this floor's configuration
        // (e.g. soojustusvill when karkass is CLT) even if the toggle is
        // still truthy from an earlier karkass choice.
        if (!stepApplies(step, floor)) return null
        if (collapsed && step.hideWhenCollapsed) return null
        if (coveredAbove(step)) return null
        // Visual coverage — if any layer in `hiddenBy` is also on, this
        // layer sits behind it and would never be seen. Skip the GLB to
        // avoid rendering invisible geometry.
        if (step.hiddenBy && step.hiddenBy.some((id) => floor[id])) return null
        const layer = LAYERS[step.id]
        return <Model key={step.id} url={layer.url} yOffset={layer.yOffset ?? 0} />
      })}
      {/* Fassaad + katus: URLs come from building-level fassaadVariant,
          not LAYERS. Both are exterior → stay visible when collapsed. */}
      {floor.fassaad && wall && (
        <Model url={wall.url} yOffset={wall.yOffset} pushBack />
      )}
      {floor.katus && katusUrl && (
        <Model url={katusUrl} pushBack />
      )}
    </group>
  )
}

function House({ floors, selectedFloorId, fassaadVariant }) {
  const floor1 = floors[0]
  return (
    <>
      {BASELINE_URLS.map((url) => (
        <Model key={url} url={url} />
      ))}
      {floor1?.rodu && <Model url={GROUND_RODU_URL} />}
      {floors.map((f, i) => {
        // Collapse any completed floor the user has moved away from:
        // interior frame/insulation/gypsum/floor-slab/ceiling GLBs stay
        // out of the scene, cutting GPU + draw-call load. Facade / roof /
        // balcony (not marked hideWhenCollapsed) remain visible so the
        // building keeps its outer shell.
        const isSelected = f.id === selectedFloorId
        const collapsed = !isSelected && isFloorComplete(f)
        const floorAbove = floors[i + 1] ?? null
        return (
          <Floor
            key={f.id}
            index={i}
            floor={f}
            floorAbove={floorAbove}
            collapsed={collapsed}
            isSelected={isSelected}
            fassaadVariant={fassaadVariant}
          />
        )
      })}
    </>
  )
}

function CameraGrabber({ cameraRef, invalidateRef, onAzimuth }) {
  const { camera, invalidate } = useThree()
  cameraRef.current = camera
  invalidateRef.current = invalidate
  useFrame(() => {
    if (!onAzimuth) return
    const az = Math.atan2(camera.position.x, camera.position.z)
    onAzimuth(az)
  })
  return null
}

// Smoothly interpolates camera position + orbit target toward a goal
// pose over `duration`ms. Set `tweenRef.current` to kick off a tween;
// cleared automatically when complete.
function CameraTween({ tweenRef, controlsRef }) {
  const { camera, invalidate } = useThree()
  useFrame(() => {
    const t = tweenRef.current
    if (!t) return
    const now = performance.now()
    const u = Math.min(1, (now - t.start) / t.duration)
    // Smoothstep ease-in-out.
    const e = u * u * (3 - 2 * u)
    camera.position.lerpVectors(t.fromPos, t.toPos, e)
    const c = controlsRef.current
    if (c) {
      c.target.lerpVectors(t.fromTarget, t.toTarget, e)
      c.update()
    }
    if (u >= 1) tweenRef.current = null
    invalidate()
  })
  return null
}

export default function HouseViewer({ floors, selectedFloorId = 1, fassaadVariant = null, structuralWarning = null }) {
  const fassaadVariantObj = useMemo(
    () => fassaadVariantById(fassaadVariant),
    [fassaadVariant],
  )
  const controls = useRef(null)
  const cameraRef = useRef(null)
  const invalidateRef = useRef(null)
  const tweenRef = useRef(null)
  const [azimuth, setAzimuth] = useState(0)
  const [gridOn, setGridOn] = useState(false)
  const [panelOpen, setPanelOpen] = useState(true)
  const initialCamPos = useMemo(() => [30, 22, 42], [])
  const builtCount = floors.filter(isFloorComplete).length
  // Camera focus lives on the midpoint of the currently selected floor so
  // switching floors visually scrolls the camera up/down the building.
  const focusY = (selectedFloorId - 0.5) * FLOOR_HEIGHT
  const targetY = focusY

  const withRig = (fn) => () => {
    const c = controls.current
    const cam = cameraRef.current
    if (!c || !cam) return
    fn(c, cam)
    c.update()
    invalidateRef.current?.()
  }

  const panY = (delta) => withRig((c, cam) => {
    c.target.y += delta
    cam.position.y += delta
  })
  const dolly = (factor) => withRig((c, cam) => {
    const offset = cam.position.clone().sub(c.target).multiplyScalar(factor)
    const next = offset.length()
    if (next < 3 || next > 120) return
    cam.position.copy(c.target).add(offset)
  })
  const orbit = (deltaAz) => withRig((c, cam) => {
    const offset = cam.position.clone().sub(c.target)
    const r = Math.hypot(offset.x, offset.z)
    const a = Math.atan2(offset.x, offset.z) + deltaAz
    cam.position.x = c.target.x + Math.sin(a) * r
    cam.position.z = c.target.z + Math.cos(a) * r
  })
  // Tween to a preset pose over ~450ms instead of snapping.
  const tweenTo = (toPos, toTarget, duration = 450) => {
    const c = controls.current
    const cam = cameraRef.current
    if (!c || !cam) return
    tweenRef.current = {
      fromPos: cam.position.clone(),
      toPos: toPos.clone(),
      fromTarget: c.target.clone(),
      toTarget: toTarget.clone(),
      start: performance.now(),
      duration,
    }
    invalidateRef.current?.()
  }
  const view = (preset) => () => {
    const d = 45
    let toPos
    let toTarget = new THREE.Vector3(0, targetY, 0)
    if (preset === 'ees') toPos = new THREE.Vector3(0, targetY, d)
    else if (preset === 'kylg') toPos = new THREE.Vector3(d, targetY, 0)
    else if (preset === 'ylalt') toPos = new THREE.Vector3(0, d + targetY, 0.01)
    else if (preset === 'parkla') {
      // Dive below ground to the parking floor. Target sits inside the parking
      // volume; camera is slightly above + offset so the entry portal / ramp
      // is in frame rather than clipping through the slab.
      toTarget = new THREE.Vector3(0, -1.8, 0)
      toPos = new THREE.Vector3(14, -0.5, 14)
    }
    else toPos = new THREE.Vector3(30, 22, 42)
    tweenTo(toPos, toTarget)
  }
  const reset = () => tweenTo(
    new THREE.Vector3(...initialCamPos),
    new THREE.Vector3(0, targetY, 0),
  )

  // When the user picks a different floor in the sidebar, slide the
  // orbit target vertically to that floor's midpoint. Keep the current
  // camera X/Z angle, just shift the camera and the target Y by the
  // same delta so the framing stays stable.
  const lastFocusRef = useRef(selectedFloorId)
  useEffect(() => {
    if (lastFocusRef.current === selectedFloorId) return
    lastFocusRef.current = selectedFloorId
    const c = controls.current
    const cam = cameraRef.current
    if (!c || !cam) return
    const deltaY = focusY - c.target.y
    tweenRef.current = {
      fromPos: cam.position.clone(),
      toPos: cam.position.clone().setY(cam.position.y + deltaY),
      fromTarget: c.target.clone(),
      toTarget: c.target.clone().setY(focusY),
      start: performance.now(),
      duration: 500,
    }
    invalidateRef.current?.()
  }, [selectedFloorId, focusY])

  return (
    <div className="viewer">
      <Canvas
        frameloop="demand"
        dpr={[1, 1.5]}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.25,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        camera={{ position: initialCamPos, fov: 40, near: 0.1, far: 500 }}
        onCreated={({ gl, invalidate }) => {
          const canvas = gl.domElement
          const onLost = (e) => {
            // Prevent default so browser attempts auto-restore; avoids
            // ErrorBoundary trip when GPU driver recycles the context.
            e.preventDefault()
            // eslint-disable-next-line no-console
            console.warn('WebGL context lost — attempting auto-restore')
          }
          const onRestored = () => {
            // eslint-disable-next-line no-console
            console.info('WebGL context restored')
            invalidate()
          }
          canvas.addEventListener('webglcontextlost', onLost, false)
          canvas.addEventListener('webglcontextrestored', onRestored, false)
        }}
      >
        {/* Canvas background is transparent — the warm radial gradient
            lives in CSS so the plain WebGL clear doesn't cover it. */}
        <ambientLight intensity={0.9} />
        <hemisphereLight args={['#ffffff', '#d8d0b8', 0.8]} />
        <directionalLight position={[20, 36, 14]} intensity={1.6} />
        <directionalLight position={[-18, 20, -14]} intensity={0.5} />
        <Suspense fallback={null}>
          <House floors={floors} selectedFloorId={selectedFloorId} fassaadVariant={fassaadVariantObj} />
        </Suspense>
        <ContactShadows
          position={[0, 0.01, 0]}
          scale={70}
          blur={2.6}
          far={30}
          opacity={0.35}
          resolution={512}
          frames={1}
        />
        {gridOn && (
          <Grid
            args={[80, 80]}
            cellSize={1}
            cellThickness={0.6}
            cellColor="#b8ad8a"
            sectionSize={5}
            sectionThickness={1.1}
            sectionColor="#6b7a55"
            fadeDistance={90}
            fadeStrength={1.4}
            infiniteGrid
            position={[0, 0.002, 0]}
          />
        )}
        <OrbitControls
          ref={controls}
          makeDefault
          enablePan
          screenSpacePanning
          target={[0, targetY, 0]}
          minDistance={3}
          maxDistance={120}
          maxPolarAngle={Math.PI / 2.05}
          rotateSpeed={0.55}
          zoomSpeed={0.7}
          panSpeed={0.7}
        />
        <CameraGrabber cameraRef={cameraRef} invalidateRef={invalidateRef} onAzimuth={setAzimuth} />
        <CameraTween tweenRef={tweenRef} controlsRef={controls} />
        {/* Dynamic quality: during orbit/pan DPR drops toward min[0]=1 so
            motion stays smooth, then restores to max[1]=1.5 at rest for
            crisp stills. Events throttle during interaction too. */}
        <AdaptiveDpr pixelated={false} />
        <AdaptiveEvents />
      </Canvas>

      <div className="viewer-hud" aria-hidden>
        <div className="hud-badge">
          <span className="hud-badge-num">{builtCount}</span>
          <span className="hud-badge-lbl">/ {MAX_FLOORS} korrust</span>
        </div>
        {structuralWarning && (
          <StructuralWarning warning={structuralWarning} />
        )}
      </div>

      {!panelOpen && (
        <button
          type="button"
          className="viewer-controls-toggle"
          onClick={() => setPanelOpen(true)}
          title="Näita juhtnuppe"
          aria-label="Näita juhtnuppe"
        >
          ⚙
        </button>
      )}

      {panelOpen && (
      <div className="viewer-controls" aria-label="Vaate juhtimine">
        <div className="vc-header">
          <span className="vc-title">Vaade</span>
          <button
            type="button"
            className="vc-close"
            onClick={() => setPanelOpen(false)}
            title="Peida"
            aria-label="Peida juhtnupud"
          >
            ×
          </button>
        </div>
        <div className="vc-section">
          <span className="vc-label">Liikumine</span>
          <div className="vc-grid vc-grid-3">
            <span />
            <button type="button" onClick={panY(1.5)} title="Liigu üles" aria-label="Liigu üles">↑</button>
            <span />
            <button type="button" onClick={orbit(-Math.PI / 12)} title="Pööra vasakule" aria-label="Pööra vasakule">⟲</button>
            <button type="button" onClick={panY(-1.5)} title="Liigu alla" aria-label="Liigu alla">↓</button>
            <button type="button" onClick={orbit(Math.PI / 12)} title="Pööra paremale" aria-label="Pööra paremale">⟳</button>
          </div>
        </div>

        <div className="vc-section">
          <span className="vc-label">Suum</span>
          <div className="vc-row">
            <button type="button" onClick={dolly(0.85)} title="Suumi sisse" aria-label="Suumi sisse">＋</button>
            <button type="button" onClick={dolly(1.18)} title="Suumi välja" aria-label="Suumi välja">−</button>
          </div>
        </div>

        <div className="vc-section">
          <span className="vc-label">Vaated</span>
          <div className="vc-row vc-row-wrap">
            <button type="button" onClick={view('ees')}>Ees</button>
            <button type="button" onClick={view('kylg')}>Külg</button>
            <button type="button" onClick={view('ylalt')}>Ülalt</button>
            <button type="button" onClick={view('iso')}>Iso</button>
            <button type="button" onClick={view('parkla')} title="Vaata parklat">Parkla</button>
          </div>
        </div>

        <div className="vc-footer">
          <button
            type="button"
            className={`vc-toggle ${gridOn ? 'is-on' : ''}`}
            onClick={() => setGridOn((v) => !v)}
            aria-pressed={gridOn}
            title="Näita võrku"
          >
            Võrk
          </button>
          <button type="button" className="vc-reset" onClick={reset}>Lähtesta</button>
        </div>
      </div>
      )}

      <img
        src="/logo.png"
        alt=""
        className="viewer-watermark"
        aria-hidden
      />

      <div className="viewer-compass" title="Kompass" aria-hidden>
        <svg viewBox="-50 -50 100 100" style={{ transform: `rotate(${-azimuth}rad)` }}>
          <circle cx="0" cy="0" r="44" fill="rgba(255,255,255,0.85)" stroke="var(--brand-line)" strokeWidth="1.5" />
          <polygon points="0,-34 8,6 0,-2 -8,6" fill="var(--brand-accent)" />
          <polygon points="0,34 8,-6 0,2 -8,-6" fill="var(--brand-green-dark)" opacity="0.55" />
          <text x="0" y="-16" textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--brand-ink)" fontFamily="var(--font-display)">N</text>
        </svg>
      </div>

      <LoadingOverlay />
    </div>
  )
}

// Visualises the failure mode when the building is load-bearing invalid.
// `karkass` under → vertical compression ("muljumine"); `osb` under →
// parallelogram shear ("rombdeformatsioon"); `kips` under → flame pulse
// (fire-resistance). Pure SVG + CSS keyframes — no three.js tie-in.
function StructuralWarning({ warning }) {
  return (
    <div className={`viewer-warning viewer-warning-${warning.reason}`} role="alert">
      <div className="viewer-warning-icon" aria-hidden>
        {warning.reason === 'karkass' && (
          <svg viewBox="0 0 40 40" className="warn-anim warn-anim-crush">
            <rect x="6"  y="4"  width="6" height="32" rx="1" fill="currentColor" />
            <rect x="17" y="4"  width="6" height="32" rx="1" fill="currentColor" />
            <rect x="28" y="4"  width="6" height="32" rx="1" fill="currentColor" />
            <rect x="2"  y="34" width="36" height="4" fill="currentColor" opacity="0.4" />
          </svg>
        )}
        {warning.reason === 'osb' && (
          <svg viewBox="0 0 40 40" className="warn-anim warn-anim-shear">
            <rect x="6" y="6" width="28" height="28" rx="1" fill="none" stroke="currentColor" strokeWidth="2.5" />
            <line x1="6"  y1="6"  x2="34" y2="34" stroke="currentColor" strokeWidth="1.2" opacity="0.5" />
            <line x1="34" y1="6"  x2="6"  y2="34" stroke="currentColor" strokeWidth="1.2" opacity="0.5" />
          </svg>
        )}
        {warning.reason === 'kips' && (
          <svg viewBox="0 0 40 40" className="warn-anim warn-anim-flame">
            <path
              d="M20 4 C 14 14, 10 18, 10 26 a10 10 0 0 0 20 0 c 0-6 -4-10 -6-16 -1 4 -3 6 -4 10 z"
              fill="currentColor"
            />
          </svg>
        )}
      </div>
      <div className="viewer-warning-text">
        <strong>Kandevõime ohus</strong>
        <span>Korrus {warning.floorId}: {warning.text}</span>
      </div>
    </div>
  )
}

function LoadingOverlay() {
  const { active, progress } = useProgress()
  if (!active) return null
  return (
    <div className="viewer-loading" role="status" aria-live="polite">
      <div className="spinner" />
      <span>Laadin mudeleid… {Math.round(progress)}%</span>
    </div>
  )
}

// Preload every GLB up front so building a floor doesn't stall on network I/O.
BASELINE_URLS.forEach((url) => useGLTF.preload(url))
useGLTF.preload(GROUND_RODU_URL)
VARIANT_STEPS.forEach((s) => s.variants.forEach((v) => useGLTF.preload(v.url)))
LAYER_TOGGLE_STEPS.forEach((s) => useGLTF.preload(LAYERS[s.id].url))
Object.values(SOOJUSTUS_URLS).forEach((url) => useGLTF.preload(url))
FASSAAD_VARIANTS.forEach((v) => {
  ;[v.wall, v.wall1K, v.wall2K, v.trepikoda1K, v.trepikoda2K, v.katus]
    .filter(Boolean)
    .forEach((url) => useGLTF.preload(url))
})
