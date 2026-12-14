import { useRef, useState } from 'react'
import Icon from '../../components/Icon.jsx'
import NameDialog from '../../components/NameDialog.jsx'
import { TOPIC_STATES } from '../../widgets/estudios/study.js'
import SubjectAgenda from './SubjectAgenda.jsx'
import OrganizeDrop from './OrganizeDrop.jsx'
import OrganizeReview from './OrganizeReview.jsx'
import ResourceFrames from './ResourceFrames.jsx'
import { applyReview, buildReview, countReview, fallbackProposal } from './organize.js'
import { deleteFile } from '../../lib/fileStore.js'
import { proposeOrganization } from '../../services/organizeService.js'
import { METRICS, SUBJECT_PALETTE, changeSubject, metricsOf, practicesOf, progressFor, reorderUnits, soft, unitProgress } from './helpers.js'

/** Estado de una unidad según sus temas. */
function unitState(u) {
  const { clear, total } = unitProgress(u)
  if (total && clear === total) return { label: 'Terminada', color: '#3DDC97' }
  if (clear || u.topics.some((t) => t.state === 'doing')) return { label: 'En curso', color: '#3185FC' }
  return { label: 'Sin empezar', color: '#DADCE0' }
}

/** Página de una asignatura: progreso a tu medida, entregas, unidades y recursos. */
export default function SubjectView({ data, update, subject, back, openUnit, onDelete }) {
  const [dialog, setDialog] = useState(null) // null | 'new' | { rename: unitId }
  const [review, setReview] = useState(null) // propuesta de organización en revisión
  const [reviewMsg, setReviewMsg] = useState('')
  const [docsText, setDocsText] = useState([]) // lo leído de cada documento (para «Rehacer propuesta»)
  const [busy, setBusy] = useState(false)
  const [palette, setPalette] = useState(false) // selector de color de la asignatura
  const [banner, setBanner] = useState('')
  const subjects = data.subjects ?? []
  const titleRef = useRef(null)
  const [editName, setEditName] = useState(null) // nombre de la asignatura mientras se edita (doble clic en el título)
  const p = progressFor(subject, data.assignments)
  const toggleMetric = (k) => changeSubject(update, subject.id, (s) => ({ ...s, metrics: { ...metricsOf(s), [k]: !metricsOf(s)[k] } }))
  const addUnit = (name) => { changeSubject(update, subject.id, (s) => ({ ...s, units: [...s.units, { id: crypto.randomUUID(), name, topics: [] }] })); setDialog(null) }
  // Reordenar las unidades arrastrando
  const [dragU, setDragU] = useState(null) // { id, over, after }
  const dropU = () => {
    const d = dragU
    setDragU(null)
    if (d?.over && d.over !== d.id) changeSubject(update, subject.id, (s) => ({ ...s, units: reorderUnits(s.units, d.id, d.over, d.after) }))
  }
  const unitDrag = (u) => ({
    draggable: true,
    onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', u.id); setDragU({ id: u.id, over: null, after: false }) },
    onDragEnd: () => setDragU(null),
    onDragOver: (e) => { if (!dragU) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); const after = e.clientX > r.left + r.width / 2; if (dragU.over !== u.id || dragU.after !== after) setDragU({ ...dragU, over: u.id, after }) },
    onDrop: (e) => { e.preventDefault(); dropU() },
  })
  // Cambiar el nombre de la asignatura: las entregas, exámenes y tareas que la usan pasan a llamarse igual
  const renameSubject = (name) => {
    const short = name.toUpperCase().slice(0, 14)
    const taken = (subjects ?? []).some((x) => x.id !== subject.id && x.short.toLowerCase() === short.toLowerCase())
    if (taken) { setBanner('Ya tienes otra asignatura con ese nombre.'); setTimeout(() => setBanner(''), 6000); setDialog(null); return }
    const old = subject.short
    update((d) => ({
      ...d,
      subjects: (d.subjects ?? []).map((x) => (x.id === subject.id ? { ...x, name, short } : x)),
      assignments: (d.assignments ?? []).map((a) => (a.course === old ? { ...a, course: short } : a)),
      timetable: d.timetable?.cells ? { ...d.timetable, cells: Object.fromEntries(Object.entries(d.timetable.cells).map(([k, v]) => [k, v === old ? short : v])) } : d.timetable, // las casillas del horario
      tasks: (d.tasks ?? []).map((t) => (t.course === old || t.courses?.includes(old) ? { ...t, course: t.course === old ? short : t.course, courses: t.courses?.map((c) => (c === old ? short : c)) } : t)),
    }))
    setDialog(null)
  }
  const removeUnit = (id) => { changeSubject(update, subject.id, (s) => ({ ...s, units: s.units.filter((u) => u.id !== id) })); setDialog(null) }
  const renameUnit = (id, name) => { changeSubject(update, subject.id, (s) => ({ ...s, units: s.units.map((u) => (u.id === id ? { ...u, name } : u)) })); setDialog(null) }
  const startReview = (r, msg, docs) => { setReview(r); setReviewMsg(msg); setDocsText(docs) }
  const cancelReview = () => { Object.values(review.docs).forEach((d) => deleteFile(d.file.id).catch(() => {})); setReview(null) }
  const redo = async () => {
    setBusy(true)
    const docs = docsText.filter((d) => review.docs[d.id])
    let result
    let msg = ''
    try { result = await proposeOrganization(subject.name, docs.map((d) => ({ id: d.id, name: d.file.name, pages: d.pages, text: d.text }))); if (!result?.units) throw new Error('bad') } catch { result = fallbackProposal(docs); msg = 'La IA no está disponible ahora: organización básica por los nombres de los archivos.' }
    setReview(buildReview(result, docs)); setReviewMsg(msg); setBusy(false)
  }
  const create = () => {
    const { units, merges, resources } = applyReview(review, subject.id)
    const c = countReview(review)
    changeSubject(update, subject.id, (s) => {
      const empty = !merges.length && s.units.every((u) => !u.topics.length && !practicesOf(u).length && !u.temario) // solo unidades vacías: se sustituyen
      // los temas de una unidad que ya existía se añaden a ella (si el tema ya está, se le suman los documentos)
      const base = s.units.map((u) => {
        const add = merges.filter((m) => m.unitId === u.id).flatMap((m) => m.topics)
        if (!add.length) return u
        const topics = [...u.topics]
        add.forEach((t) => { const k = topics.findIndex((x) => x.name.trim().toLowerCase() === t.name.trim().toLowerCase()); if (k >= 0) topics[k] = { ...topics[k], pdfs: [...(topics[k].pdfs ?? []), ...t.pdfs] }; else topics.push(t) })
        return { ...u, topics }
      })
      return units.length || merges.length ? { ...s, units: empty ? units : [...base, ...units] } : s
    })
    if (resources.length) update((d) => ({ ...d, resources: [...(d.resources ?? []), ...resources] }))
    setReview(null)
    setBanner(`Creado: ${c.units} unidades, ${c.topics} temas y ${c.docs} documentos${c.loose ? ` (+ ${c.loose} en Recursos)` : ''}.`)
    setTimeout(() => setBanner(''), 9000)
  }
  const R = 46
  const C = 2 * Math.PI * R

  return (
    <div className="page study">
      <header className="page-head">
        <div className="head-line">
          <button className="icon-btn" onClick={back} aria-label="Volver a Estudios" title="Volver"><Icon name="back" /></button>
          {/* Doble clic: la palabra queda seleccionada y el propio título se puede editar (sin cambiar de sitio nada de lo de al lado) */}
          <h1 className={`sv-title ${editName !== null ? 'is-editing' : ''}`} ref={titleRef} contentEditable={editName !== null} suppressContentEditableWarning spellCheck={false}
            title={editName === null ? 'Doble clic para cambiar el nombre' : undefined} aria-label={editName !== null ? 'Nombre de la asignatura' : undefined}
            onDoubleClick={() => {
              if (editName !== null) return
              const sel = window.getSelection(); const keep = sel?.rangeCount ? sel.getRangeAt(0).cloneRange() : null
              setEditName(subject.name)
              requestAnimationFrame(() => { const el = titleRef.current; if (!el) return; el.focus(); if (keep) { sel.removeAllRanges(); sel.addRange(keep) } })
            }}
            onBlur={(e) => { if (editName === null) return; const n = e.currentTarget.textContent.replace(/\s+/g, ' ').trim(); setEditName(null); if (n && n !== subject.name) renameSubject(n); else e.currentTarget.textContent = subject.name }}
            onKeyDown={(e) => { if (editName === null) return; if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } else if (e.key === 'Escape') { e.preventDefault(); e.currentTarget.textContent = subject.name; setEditName(null); e.currentTarget.blur() } }}
            onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' ')) }}>{subject.name}</h1>
          <div className="sc-wrap">
            <button className="sc-dot" style={{ background: subject.color, '--c': subject.color }} onClick={() => setPalette(!palette)} aria-expanded={palette} aria-label="Cambiar el color de la asignatura" title="Cambiar color" />
            {palette && (
              <>
                <div className="sc-back" onClick={() => setPalette(false)} />
                <div className="card sc-pop" role="listbox" aria-label="Colores">
                  {SUBJECT_PALETTE.map((c) => (
                    <button key={c} role="option" aria-selected={c === subject.color} className={`sc-opt ${c === subject.color ? 'on' : ''}`} style={{ background: c }} aria-label={`Color ${c}`}
                      onClick={() => { changeSubject(update, subject.id, (x) => ({ ...x, color: c })); setPalette(false) }}>
                      {c === subject.color && <Icon name="check" size={14} color="#FFFFFF" strokeWidth={3.2} />}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        <button className="icon-btn" onClick={() => { if (window.confirm(`¿Eliminar ${subject.short} con todo su contenido?`)) onDelete() }} aria-label="Eliminar asignatura" title="Eliminar asignatura"><Icon name="trash" /></button>
      </header>

      {banner && <p className="og-banner" role="status"><Icon name="check" size={20} color="#0F6B45" strokeWidth={3} />{banner}</p>}
      {review ? <OrganizeReview review={review} setReview={setReview} existing={subject.units} message={reviewMsg} busy={busy} onCreate={create} onRedo={redo} onCancel={cancelReview} /> : (<>
      <div className="study-mid subject-top">
        <section className="card progress-card" style={{ background: soft(subject.color, 28), boxShadow: 'none' }}>
          <svg className="ring-svg" width="120" height="120" viewBox="0 0 120 120" role="img" aria-label={`Progreso ${p.pct} %`}>
            <circle cx="60" cy="60" r={R} fill="none" stroke={soft(subject.color, 40)} strokeWidth="14" />
            {p.pct > 0 && <circle cx="60" cy="60" r={R} fill="none" stroke={subject.color} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${(p.pct / 100) * C} ${C}`} transform="rotate(-90 60 60)" />}
            <text x="60" y="68" textAnchor="middle" fontSize="24" fontWeight="700" fill="#202124">{p.pct} %</text>
          </svg>
          <div className="progress-def">
            <span className="muted">¿Qué cuenta en tu progreso?</span>
            <div className="metric-chips">
              {Object.entries(METRICS).map(([k, m]) => (
                <button key={k} className={`seg-chip ${p.on[k] ? 'on' : ''}`} aria-pressed={p.on[k]} onClick={() => toggleMetric(k)}>{m.label}</button>
              ))}
            </div>
          </div>
        </section>
        <div className="subject-side">
          <section className="card deliv-card"><SubjectAgenda data={data} update={update} subject={subject} subjects={subjects} /></section>
        </div>
      </div>

      <OrganizeDrop subjectName={subject.name} onReview={startReview} />

      <div className="head-line unit-head">
        <h2 className="page-h2">Unidades</h2>
        <button className="icon-btn unit-add" onClick={() => setDialog('new')} aria-label="Añadir unidad" title="Añadir unidad"><Icon name="plus" size={20} /></button>
      </div>
      <div className="unit-cards">
        {subject.units.map((u, i) => {
          const up = unitProgress(u)
          const st = unitState(u)
          return (
            <div key={u.id} className={`unit-wrap ${dragU?.id === u.id ? 'is-dragging' : ''} ${dragU?.over === u.id && dragU.id !== u.id ? (dragU.after ? 'drop-after' : 'drop-before') : ''}`} style={{ '--i': i }} {...unitDrag(u)}>
            <button className="card unit-card unit-btn" onClick={() => openUnit(u.id)}>
              <span className="w-row"><b className="unit-title">{u.name}</b><b>{up.clear} de {up.total}</b></span>
              <span className="bar"><span style={{ width: `${up.total ? (up.clear / up.total) * 100 : 0}%`, background: subject.color }} /></span>
              <span className="state-chip" style={{ background: soft(st.color, 35) }}>{st.label}</span>
              {u.topics.map((t) => <span key={t.id} className="unit-topic"><span className="unit-topic-name">{t.name}</span><Icon name={t.state === 'clear' ? 'check' : 'clock'} size={16} color={TOPIC_STATES.find((x) => x.id === t.state)?.id === 'clear' ? '#3DDC97' : '#9AA0A6'} /></span>)}
            </button>
            <button className="icon-btn unit-edit" onClick={() => setDialog({ rename: u.id })} aria-label={`Cambiar el nombre de ${u.name}`} title="Editar unidad"><Icon name="pen" size={16} /></button>
            </div>
          )
        })}
      </div>
      {dialog === 'new' && <NameDialog title="Nombre de la unidad" placeholder="Hilos y concurrencia" onSubmit={addUnit} onClose={() => setDialog(null)} />}
      {dialog?.rename && <NameDialog title="Nombre de la unidad" initial={subject.units.find((u) => u.id === dialog.rename)?.name} onSubmit={(n) => renameUnit(dialog.rename, n)} onDelete={() => removeUnit(dialog.rename)} deleteLabel="Eliminar unidad" deleteWarning="Se borrarán todos sus temas, apuntes y prácticas. No se puede deshacer." onClose={() => setDialog(null)} />}

      <h2 className="page-h2 page-gap">Recursos</h2>
      <ResourceFrames data={data} update={update} subjectId={subject.id} />
      </>)}
    </div>
  )
}
