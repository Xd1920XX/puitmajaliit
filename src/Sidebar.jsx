import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import Confetti from './Confetti.jsx'
import { FASSAAD_VARIANTS, FLOOR_STEPS, KARKASS_VARIANTS, LAYERS, MAX_FLOORS, fassaadVariantById } from './config.js'
import {
  canAddKatus,
  canSelectFloor,
  floorProgress,
  isFloorComplete,
  isStepDone,
  isStepEnabled,
  roofFloorId,
  stepApplies,
} from './floorState.js'
import { formatTime } from './formatTime.js'
import { MAX_TOTAL_SCORE, evaluateGame } from './scoring.js'

function VariantGrid({ step, selectedId, enabled, onPick }) {
  return (
    <div className="variant-grid-wrap">
      <div className="variant-grid" role="radiogroup" aria-label={step.label}>
        {step.variants.map((v) => {
          const selected = selectedId === v.id
          return (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`variant ${selected ? 'is-selected' : ''}`}
              disabled={!enabled}
              onClick={() => onPick(selected ? null : v.id)}
              title={selected ? 'Klõpsa uuesti eemaldamiseks' : undefined}
            >
              {v.label}
            </button>
          )
        })}
      </div>
      {selectedId && enabled && (
        <button
          type="button"
          className="variant-clear"
          onClick={() => onPick(null)}
          title={`Eemalda ${step.label.toLowerCase()}`}
        >
          ⟲ Eemalda valik
        </button>
      )}
    </div>
  )
}

function LayerToggle({ label, on, enabled, onClick }) {
  return (
    <button
      type="button"
      className={`layer-toggle ${on ? 'is-on' : ''}`}
      disabled={!enabled}
      aria-pressed={on}
      onClick={onClick}
    >
      <span>{label}</span>
      <span className="layer-state">{on ? 'Lisatud ✓' : 'Lisa'}</span>
    </button>
  )
}

// Fassaad step UI — building-level variant choice. Until a variant is
// picked, show A/B/C selector (clicking one sets the global variant and
// toggles fassaad on for this floor). Once chosen, show the regular
// toggle + "Vaheta viimistlus" to clear the variant across the build.
function FassaadStep({ enabled, floor, variantId, onPickVariant, onToggle }) {
  const current = fassaadVariantById(variantId)
  if (!current) {
    return (
      <div className="variant-grid" role="radiogroup" aria-label="Fassaadi viimistlus">
        {FASSAAD_VARIANTS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={false}
            className="variant"
            disabled={!enabled}
            onClick={() => onPickVariant(v.id)}
            title="Vali fassaadi viimistlus"
          >
            {v.label}
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="fassaad-step">
      <LayerToggle
        label={`Fassaad — ${current.label}`}
        on={floor.fassaad}
        enabled={enabled}
        onClick={onToggle}
      />
      <button
        type="button"
        className="fassaad-swap"
        onClick={() => onPickVariant(null)}
        title="Lähtesta fassaadi viimistluse valik (mõjutab kogu hoonet)"
      >
        ⟲ Vaheta viimistlus
      </button>
    </div>
  )
}

const chipsGridStyle = {
  gridTemplateColumns: `repeat(${MAX_FLOORS}, minmax(0, 1fr))`,
}

function karkassLabel(id) {
  return KARKASS_VARIANTS.find((v) => v.id === id)?.label ?? id
}

function BuildingSummary({ floors, roofId, elapsedMs = 0 }) {
  const builtFloors = floors.filter((f) => f.id <= (roofId ?? MAX_FLOORS) && (f.karkass || Object.keys(LAYERS).some((k) => f[k])))
  const karkassBreakdown = useMemo(() => {
    const counts = {}
    builtFloors.forEach((f) => {
      if (!f.karkass) return
      counts[f.karkass] = (counts[f.karkass] ?? 0) + 1
    })
    return counts
  }, [builtFloors])
  const { total: totalScore, rawTotal, zeroed, message } = useMemo(() => evaluateGame(floors), [floors])
  const feedbackTone = zeroed ? 'is-crit' : message?.id === 'OK' ? 'is-ok' : 'is-warn'

  return (
    <div className="summary">
      <div className="summary-row summary-score">
        <span>Punktid</span>
        <strong>{totalScore} / {MAX_TOTAL_SCORE}</strong>
      </div>
      {zeroed && rawTotal > 0 && (
        <div className="summary-row summary-sub">
          <span>Õigesti koostatud konstruktsioon</span>
          <strong>{rawTotal} / {MAX_TOTAL_SCORE}</strong>
        </div>
      )}
      {message && (
        <div className={`summary-feedback ${feedbackTone}`} role="note">
          <strong>{message.title}</strong>
          <p>{message.body}</p>
        </div>
      )}
      <div className="summary-row">
        <span>Aeg</span>
        <strong>{formatTime(elapsedMs)}</strong>
      </div>
      <div className="summary-row">
        <span>Korruseid</span>
        <strong>{roofId ?? builtFloors.length}</strong>
      </div>
      <div className="summary-row">
        <span>Katus paigaldatud korrusel</span>
        <strong>{roofId ?? '—'}</strong>
      </div>
      <div className="summary-block">
        <span>Konstruktsioonid</span>
        <ul>
          {Object.entries(karkassBreakdown).map(([id, n]) => (
            <li key={id}>
              <strong>{n}×</strong> {karkassLabel(id)}
            </li>
          ))}
          {Object.keys(karkassBreakdown).length === 0 && <li>—</li>}
        </ul>
      </div>
    </div>
  )
}

export default function Sidebar({
  floors,
  selectedFloorId,
  fassaadVariant = null,
  onPickFassaadVariant = null,
  onSelectFloor,
  onVariant,
  onToggleLayer,
  onReset,
  onCopyPreviousFloor,
  onResetFloor,
  elapsedMs = 0,
  remainingMs = null,
  timerStarted = false,
  submitted = false,
  finalized = false,
  game = null,
  academyUser = null,
  onSubmitBuilding = null,
  onResumeBuilding = null,
  onFinalizeBuilding = null,
  onSubmitToAcademy = null,
  onReturnToAcademy = null,
  onGoToGameSelect = null,
}) {
  const fassaadVariantObj = fassaadVariantById(fassaadVariant)
  const floor = floors.find((f) => f.id === selectedFloorId)
  const doneCount = floors.filter(isFloorComplete).length
  const canGoPrev = selectedFloorId > 1
  const complete = isFloorComplete(floor)
  const roofId = roofFloorId(floors)
  const buildingSubmittable = roofId !== null
  const roofOnThisFloor = roofId === selectedFloorId
  const hasNextFloor = selectedFloorId < MAX_FLOORS && !buildingSubmittable
  const canGoNext = hasNextFloor && complete
  const progress = floorProgress(floor)
  const progressPct = Math.round((progress.done / progress.total) * 100)

  const [confirmReset, setConfirmReset] = useState(false)
  const [confirmResetFloor, setConfirmResetFloor] = useState(false)
  const [showSubmit, setShowSubmit] = useState(false)
  const [infoStepId, setInfoStepId] = useState(null)
  const [submitState, setSubmitState] = useState('idle')
  const [submitError, setSubmitError] = useState(null)
  const submitFiredRef = useRef(false)

  const scoring = useMemo(() => evaluateGame(floors), [floors])
  const totalScore = scoring.total

  const prevFloor = floors.find((f) => f.id === selectedFloorId - 1)
  const canCopyPrev =
    selectedFloorId > 1 &&
    prevFloor &&
    FLOOR_STEPS.some((s) => (s.kind === 'variant' ? prevFloor[s.id] !== null : prevFloor[s.id] === true))
  const floorHasAnyStep = FLOOR_STEPS.some((s) =>
    s.kind === 'variant' ? floor[s.id] !== null : floor[s.id] === true,
  )

  const panelRef = useRef(null)
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0
  }, [selectedFloorId])

  const confirmRef = useRef(null)
  useEffect(() => {
    if (complete && confirmRef.current) {
      confirmRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [complete, roofOnThisFloor])

  const anyWork = floors.some((f) => FLOOR_STEPS.some((s) => isStepDone(f, s)))

  const handleResetClick = () => {
    if (!anyWork) {
      onReset()
      return
    }
    setConfirmReset(true)
  }
  const confirmedReset = () => {
    setConfirmReset(false)
    onReset()
  }

  const handleConfirmFloor = () => {
    if (buildingSubmittable) {
      requestSubmit()
    } else if (hasNextFloor) {
      onSelectFloor(selectedFloorId + 1)
    }
  }

  // Fire Academy submit. Idempotent per "finalize cycle" — reset after a
  // successful resume (only possible pre-finalize) so a later finalize
  // re-submits with the newer score.
  const fireAcademySubmit = () => {
    if (submitFiredRef.current) return
    submitFiredRef.current = true
    if (!academyUser || !onSubmitToAcademy) {
      setSubmitState('skipped')
      return
    }
    setSubmitState('pending')
    setSubmitError(null)
    onSubmitToAcademy({
      score: totalScore,
      duration_seconds: Math.round(elapsedMs / 1000),
      finished_at: new Date().toISOString(),
      floors_count: roofId ?? floors.length,
    })
      .then(() => setSubmitState('ok'))
      .catch((err) => {
        setSubmitState('error')
        setSubmitError(err?.message || 'Teadmata viga')
      })
  }

  // "Esita ehitis kontrolliks" — freeze timer + open preview modal.
  // No Academy write yet; that fires on finalize.
  const requestSubmit = () => {
    onSubmitBuilding?.()
    setShowSubmit(true)
  }

  // When the parent flips `submitted` true externally (e.g. countdown
  // auto-submit, which also sets finalized), open modal.
  useEffect(() => {
    if (submitted && !showSubmit) setShowSubmit(true)
    if (!submitted) {
      submitFiredRef.current = false
      setSubmitState('idle')
      setSubmitError(null)
    }
  }, [submitted]) // eslint-disable-line react-hooks/exhaustive-deps

  // When finalize flips true (user clicked "Lõpeta ja salvesta" or timeout),
  // fire the Academy submit. Modal stays open in terminal state.
  useEffect(() => {
    if (finalized) fireAcademySubmit()
  }, [finalized]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Parandamiseks tagasi mängu" — close modal, resume timer.
  // Not available after finalize.
  const handleResume = () => {
    if (finalized) return
    setShowSubmit(false)
    onResumeBuilding?.()
  }

  // "Lõpeta ja salvesta" — terminal lock + Academy write.
  const handleFinalize = () => {
    onFinalizeBuilding?.()
  }

  // Timer label logic — countdown for timed games, elapsed for untimed.
  const timed = remainingMs !== null
  const timerValue = timed ? remainingMs : elapsedMs
  const timerLabel = timed ? 'Aeg jäänud' : 'Aeg'
  const timeOut = timed && remainingMs === 0 && submitted
  const timerToneClass = (() => {
    if (!timed || submitted) return ''
    if (remainingMs <= 30_000) return 'is-crit'
    if (remainingMs <= 120_000) return 'is-warn'
    return ''
  })()

  return (
    <aside className="sidebar">
      <section className="score">
        <div className="score-row">
          <span>Mäng</span>
          <strong>{game?.short ?? '—'}</strong>
        </div>
        <div className="score-row">
          <span>Korruseid valmis</span>
          <strong>{doneCount} / {MAX_FLOORS}</strong>
        </div>
        <div className="score-row">
          <span>
            {timerLabel}{' '}
            {submitted && <em className="score-flag">lukus</em>}
            {!submitted && !timerStarted && <em className="score-flag">ootel</em>}
          </span>
          <strong className={`timer ${submitted ? 'is-stopped' : ''} ${timerToneClass}`}>
            {formatTime(timerValue)}
          </strong>
        </div>
        <div className="score-row">
          <span>Punktid</span>
          <strong title="Punktid avaldatakse ehitise esitamisel">—</strong>
        </div>
      </section>

      <div className="floor-nav">
        <button
          type="button"
          className="nav-arrow"
          onClick={() => onSelectFloor(selectedFloorId - 1)}
          disabled={!canGoPrev}
          aria-label="Eelmine korrus"
          title="Eelmine korrus (← nool)"
        >
          ‹
        </button>
        <div className="floor-chips" style={chipsGridStyle}>
          {floors.map((f) => {
            const done = isFloorComplete(f)
            const enabled = canSelectFloor(floors, f.id)
            const active = f.id === selectedFloorId
            const isRoof = roofId === f.id
            const lockedByRoof = roofId !== null && f.id > roofId
            return (
              <button
                key={f.id}
                type="button"
                className={`floor-chip ${done ? 'is-done' : ''} ${active ? 'is-active' : ''} ${!enabled ? 'is-locked' : ''} ${isRoof ? 'is-roof' : ''}`}
                disabled={!enabled}
                onClick={() => onSelectFloor(f.id)}
                aria-label={`Korrus ${f.id}`}
                aria-current={active ? 'step' : undefined}
                title={
                  lockedByRoof
                    ? 'Katus paigaldatud — ehitis on lõpetatud'
                    : `Korrus ${f.id}${f.id <= 9 ? ` (${f.id})` : ''}`
                }
              >
                {f.id}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          className="nav-arrow"
          onClick={() => onSelectFloor(selectedFloorId + 1)}
          disabled={!canGoNext}
          aria-label="Järgmine korrus"
          title="Järgmine korrus (→ nool)"
        >
          ›
        </button>
      </div>

      <div className="floor-panel" ref={panelRef}>
        <div className="floor-panel-head">
          <div className="floor-panel-head-row">
            <h3>{selectedFloorId}. korrus</h3>
            <span
              className="floor-progress-label"
              aria-label={`${progress.done} / ${progress.total} kohustuslikku sammu tehtud`}
            >
              {progress.done} / {progress.total} kohustuslikku
            </span>
          </div>
          <div className="floor-progress-bar">
            <div className="floor-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <div className="floor-actions">
            {canCopyPrev && (
              <button
                type="button"
                className="floor-action"
                onClick={() => onCopyPreviousFloor?.(selectedFloorId)}
                title={`Kopeeri korruse ${selectedFloorId - 1} valikud`}
              >
                ⎘ Kopeeri korrus {selectedFloorId - 1}
              </button>
            )}
            {floorHasAnyStep && (
              <button
                type="button"
                className="floor-action floor-action-danger"
                onClick={() => setConfirmResetFloor(true)}
                title="Tühista selle korruse valikud"
              >
                ⟲ Tühista korrus
              </button>
            )}
          </div>
        </div>
        <ol className="steps">
          {FLOOR_STEPS.map((step, index) => {
            const notApplicable = !stepApplies(step, floor)
            const baseEnabled = isStepEnabled(floor, index)
            const katusBlocked =
              step.id === 'katus' && !canAddKatus(floors, selectedFloorId)
            const enabled = baseEnabled && !katusBlocked && !notApplicable
            const done = isStepDone(floor, step)
            const hint = notApplicable
              ? 'Ei kehti valitud karkassi puhul.'
              : katusBlocked
                ? `Katust saab lisada ainult ${MAX_FLOORS}. korrusele.`
                : step.hint
            return (
              <li
                key={step.id}
                className={`step ${done ? 'is-done' : ''} ${!enabled ? 'is-locked' : ''} ${step.optional ? 'is-optional' : ''} ${notApplicable ? 'is-na' : ''}`}
              >
                <div className="step-head">
                  <span className="step-num">{index + 1}</span>
                  <div className="step-title">
                    <strong>
                      {step.label}
                      {step.optional && <span className="step-opt"> · valikuline</span>}
                      {notApplicable && <span className="step-opt"> · ei kehti</span>}
                    </strong>
                    <span className="step-hint">{hint}</span>
                  </div>
                  <button
                    type="button"
                    className="step-info"
                    aria-label={`Info: ${step.label}`}
                    onClick={() => setInfoStepId(step.id)}
                    title="Mida see tähendab?"
                  >
                    ⓘ
                  </button>
                  <span className="step-state">
                    {notApplicable ? '—' : done ? '✓' : enabled ? '' : '🔒'}
                  </span>
                </div>
                <div className="step-body">
                  {step.kind === 'variant' ? (
                    <VariantGrid
                      step={step}
                      selectedId={floor[step.id]}
                      enabled={enabled}
                      onPick={(id) => onVariant(selectedFloorId, step.id, id)}
                    />
                  ) : step.id === 'fassaad' ? (
                    <FassaadStep
                      enabled={enabled}
                      floor={floor}
                      variantId={fassaadVariant}
                      onPickVariant={(id) => {
                        onPickFassaadVariant?.(id)
                        // Picking a variant implies "add fassaad on this
                        // floor"; clearing it (null) leaves the toggle as-is.
                        if (id && !floor.fassaad) {
                          onToggleLayer(selectedFloorId, 'fassaad')
                        }
                      }}
                      onToggle={() => onToggleLayer(selectedFloorId, 'fassaad')}
                    />
                  ) : (
                    <LayerToggle
                      label={LAYERS[step.id]?.label ?? step.label}
                      on={floor[step.id]}
                      enabled={enabled}
                      onClick={() => onToggleLayer(selectedFloorId, step.id)}
                    />
                  )}
                </div>
              </li>
            )
          })}
        </ol>

        {complete && !buildingSubmittable && (
          <div
            className="floor-complete"
            ref={confirmRef}
            role="status"
          >
            <div className="floor-complete-head">
              <span className="floor-complete-icon" aria-hidden>✓</span>
              <div>
                <strong>Korrus {selectedFloorId} valmis</strong>
                <p>
                  {hasNextFloor
                    ? 'Kõik kohustuslikud sammud tehtud. Lisa soovi korral valikulised või kinnita ja liigu järgmisele korrusele.'
                    : 'Viimane korrus valmis. Paigalda katus ja esita ehitis.'}
                </p>
              </div>
            </div>
            {hasNextFloor && (
              <button
                type="button"
                className="btn btn-primary is-pulse"
                onClick={handleConfirmFloor}
              >
                Kinnita korrus {selectedFloorId} →
              </button>
            )}
          </div>
        )}

        {buildingSubmittable && (
          <div
            className="floor-complete is-final"
            ref={confirmRef}
            role="status"
          >
            <div className="floor-complete-head">
              <span className="floor-complete-icon" aria-hidden>🏠</span>
              <div>
                <strong>Ehitis on valmis</strong>
                <p>
                  {roofOnThisFloor
                    ? 'Paigaldasid katuse — ehitamine on lõpetatud. Esita oma ehitis.'
                    : `Katus paigaldatud ${roofId}. korrusele. Saad esitada igalt korruselt.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary is-pulse"
              onClick={requestSubmit}
            >
              Esita ehitis kontrolliks →
            </button>
          </div>
        )}
      </div>

      <footer className="sidebar-foot">
        <button type="button" className="btn btn-ghost btn-full" onClick={handleResetClick}>
          Alusta uuesti
        </button>
        {onGoToGameSelect && (
          <button
            type="button"
            className="btn btn-ghost btn-full"
            onClick={onGoToGameSelect}
            title="Lõpeta see mäng ja vali uus"
          >
            ← Vali uus mäng
          </button>
        )}
      </footer>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Alusta uuesti?"
        tone="warning"
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(false)}>
              Tühista
            </button>
            <button type="button" className="btn btn-primary" onClick={confirmedReset}>
              Jah, kustuta kõik
            </button>
          </>
        }
      >
        <p>Kõik ehitatud korrused kaovad. Seda ei saa tagasi võtta.</p>
      </Modal>

      <Modal
        open={confirmResetFloor}
        onClose={() => setConfirmResetFloor(false)}
        title={`Tühista korrus ${selectedFloorId}?`}
        tone="warning"
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmResetFloor(false)}>
              Tühista
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setConfirmResetFloor(false)
                onResetFloor?.(selectedFloorId)
              }}
            >
              Jah, tühjenda korrus
            </button>
          </>
        }
      >
        <p>Selle korruse valikud kustutatakse. Teised korrused jäävad.</p>
      </Modal>

      {showSubmit && finalized ? (
        <FinalHero
          bgImage={fassaadVariantObj?.backgroundImage}
          timeOut={timeOut}
          scoring={scoring}
          floors={floors}
          roofId={roofId}
          elapsedMs={elapsedMs}
          submitState={submitState}
          submitError={submitError}
          academyUser={academyUser}
          onReturnToAcademy={onReturnToAcademy}
          onGoToGameSelect={
            onGoToGameSelect
              ? () => {
                  setShowSubmit(false)
                  onGoToGameSelect()
                }
              : null
          }
          onReset={() => {
            setShowSubmit(false)
            onReset()
          }}
        />
      ) : (
        <Modal
          open={showSubmit}
          onClose={handleResume}
          title="Ehitise eelvaade — kontrolliks"
          tone="success"
          actions={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleResume}
                title="Taimer jätkub — saad korruseid muuta"
              >
                Parandamiseks tagasi mängu
              </button>
              <button
                type="button"
                className="btn btn-primary is-pulse"
                onClick={handleFinalize}
                title="Lukustab tulemuse ja saadab Academy'sse — pärast seda ei saa enam muuta"
              >
                Lõpeta ja salvesta
              </button>
            </>
          }
        >
          {fassaadVariantObj?.backgroundImage && (
            <div
              className="submit-bg"
              style={{ backgroundImage: `url(${fassaadVariantObj.backgroundImage})` }}
              aria-hidden
            />
          )}
          <p className="modal-lead">
            Vaata ehitise kokkuvõtet. Saad tulemuse lukustada või tagasi mängu minna muudatuste tegemiseks.
          </p>
          <AcademySubmitStatus
            state={submitState}
            error={submitError}
            user={academyUser}
          />
          <BuildingSummary floors={floors} roofId={roofId} elapsedMs={elapsedMs} />
        </Modal>
      )}

      <StepInfoModal
        stepId={infoStepId}
        onClose={() => setInfoStepId(null)}
      />
    </aside>
  )
}

const STEP_INFO = {
  porand: {
    title: 'Põrand',
    body: 'Põrandakonstruktsioon moodustab iga korruse aluse, mis lisatakse alati esimesena enne karkassi püstitamist. Põrand aitab tagada hoone jäikust ning kannab elanike ja mööbli raskust. Alumise korruse põranda lisamine käivitab mängu taimeri.',
  },
  karkass: {
    title: 'Konstruktsioon',
    body: 'Kandev konstruktsioon. 300/400/600 mm on puitkarkassi koostamise klassikaline lahendus, kus number tähistab postide sammu seinas. CLT ehk ristkihtliimpuit on massiivpuidust element, mis täidab nii kandvat kui jäigastavat funktsiooni. CLT elementidest eluruumisisesed jäikusseinad isolatsiooni vaja.',
  },
  jaikus: {
    title: 'Puitkarkassil jäikusseinad',
    body: 'OSB plaadid naelutatakse koostatud puitkarkassi peale. Plaadid muudab seina piisavalt jäigaks, et võtta vastu tuulekoormust. Naelutussamm (50/70/100 mm) määrab, kui tihedalt naelad asetsevad — mida väiksem samm, seda tugevam sein. CLT seintes puudub jäigastava plaadi jaoks vajadus, kuna element ise on piisava jäikusega.',
  },
  soojustus: {
    title: 'Isolatsioon',
    body: 'Isolatsiooni valikunupp lisab korraga nii puitkarkassil siseseinte kui välisseinte isolatsiooni. CLT-elementide soojustamine toimub väljastpoolt ning on nähtav alles siis, kui fassaadielemendid on paigaldatud.',
  },
  kips:  {
    title: 'Kipsplaadid',
    body: 'Kipsplaadid võivad olla 1, 2 või 3 kihis, sõltuvalt hoone tuleohutusnõuetest. Mida rohkem plaadikihte, seda vastupidavam on konstruktsioon tulekahju olukorras. Vale kipsplaatide valiku korral loetakse ehitis tulepüsivuse osas kas ala- või üledimensioneerituks.',
  },
  fassaad: {
    title: 'Fassaad',
    body: 'Välimine kate — kaitseb hoone välisseina konstruktsioone ilmastikumõjude eest ning annab ehitisele visuaalse ilme.',
  },
  trepikoda: {
    title: 'Trepikoda',
    body: 'Trepikoja segment lisatakse igale korrusele. 1. korrusel paigaldub maapinna segment, ülejäänud korrustel korduv trepikoja segment.',
  },
  rodu: {
    title: 'Rõdu',
    body: 'Rõdu konstruktsioon on valikuline, mida saab hiljem ka korruste kaupa eemaldada.',
  },
  lagi: {
    title: 'Lagi',
    body: 'Laekonstruktsioon sulgeb korruse ning on vajalik enne järgmise korruse ehitamisega alustamist. Koos ülemise korruse põrandaga moodustub korrusvahelagi.',
  },
  katus: {
    title: 'Katus',
    body: 'Katuse saab paigaldada ainult viimasele (10.) korrusele. Sellega lõpeb ka ehitamine — rohkem korruseid lisada ei saa ning hoone on valmis esitamiseks.',
  },
}

function AcademySubmitStatus({ state, error, user }) {
  if (state === 'idle') return null
  if (state === 'skipped') {
    return (
      <div className="academy-submit-status is-pending" role="status">
        <span className="dot" />
        <span>Anonüümne mäng — tulemust ei salvestata Academy'sse.</span>
      </div>
    )
  }
  if (state === 'pending') {
    return (
      <div className="academy-submit-status is-pending" role="status">
        <span className="dot" />
        <span>Salvestan tulemust Academy'sse…</span>
      </div>
    )
  }
  if (state === 'ok') {
    return (
      <div className="academy-submit-status is-ok" role="status">
        <span className="dot" />
        <span>
          Tulemus salvestatud{user?.name ? ` kasutajale ${user.name}` : ''}.
        </span>
      </div>
    )
  }
  return (
    <div className="academy-submit-status is-error" role="alert">
      <span className="dot" />
      <span>
        Tulemuse salvestamine ebaõnnestus
        {error ? `: ${error}` : '.'}
      </span>
    </div>
  )
}

function FinalHero({
  bgImage,
  timeOut,
  scoring,
  floors,
  roofId,
  elapsedMs,
  submitState,
  submitError,
  academyUser,
  onReturnToAcademy,
  onGoToGameSelect,
  onReset,
}) {
  const celebrate = submitState === 'ok' && !scoring.zeroed
  return (
    <div className="final-hero" role="dialog" aria-modal="true" aria-labelledby="final-hero-title">
      {bgImage && (
        <div
          className="final-hero-bg"
          style={{ backgroundImage: `url(${bgImage})` }}
          aria-hidden
        />
      )}
      <div className="final-hero-scrim" aria-hidden />
      {celebrate && <Confetti />}
      <div className="final-hero-card">
        <header className="final-hero-head">
          <h2 id="final-hero-title">
            {timeOut ? 'Aeg otsas — tulemus lukustatud' : 'Tulemus salvestatud'}
          </h2>
        </header>
        <div className="final-hero-score">
          <span>Punktid</span>
          <strong>{scoring.total} / {MAX_TOTAL_SCORE}</strong>
        </div>
        <AcademySubmitStatus state={submitState} error={submitError} user={academyUser} />
        <BuildingSummary floors={floors} roofId={roofId} elapsedMs={elapsedMs} />
        <footer className="final-hero-actions">
          {academyUser && onReturnToAcademy && (
            <button type="button" className="btn btn-ghost" onClick={onReturnToAcademy}>
              ← Tagasi akadeemiasse
            </button>
          )}
          {onGoToGameSelect && (
            <button type="button" className="btn btn-ghost" onClick={onGoToGameSelect}>
              Vali teine mäng
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onReset}>
            Alusta uut ehitist
          </button>
        </footer>
      </div>
    </div>
  )
}

function StepInfoModal({ stepId, onClose }) {
  const info = stepId ? STEP_INFO[stepId] : null
  return (
    <Modal
      open={!!info}
      onClose={onClose}
      title={info?.title ?? ''}
      actions={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Selge
        </button>
      }
    >
      {info && <p>{info.body}</p>}
    </Modal>
  )
}
