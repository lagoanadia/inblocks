import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/Icon.jsx'
import DatePicker from '../../components/DatePicker.jsx'
import Select from '../../components/Select.jsx'
import { daysUntil, formatShort, todayISO } from '../../lib/dates.js'
import { soft } from './helpers.js'

/** Tipos del widget: color, icono y etiqueta. */
const TYPES = {
  entrega: { label: 'Entrega', plural: 'Entregas', icon: 'doc', color: '#E84855', ink: '#B3261E' },
  examen: { label: 'Examen', plural: 'Exámenes', icon: 'exam', color: '#3185FC', ink: '#1F6FEB' },
  tarea: { label: 'Tarea', plural: 'Tareas', icon: 'check', color: '#2BAE66', ink: '#1E7A46' },
}

/**
 * Entregas, exámenes y tareas en un solo widget: de UNA asignatura (`subject`) o de todas (sin `subject`, con la sigla en cada fila).
 * Cada fila lleva su estado (Por hacer / En proceso), el mismo que usa el Tablero.
 * Tres contadores grandes (entregas, exámenes, tareas) que sirven de filtro y una lista por fecha.
 * El círculo de color marca como hecho: queda abajo en «Hechas» (se recupera con un toque) y al salir de la pantalla pasa a hecho de verdad.
 * Los exámenes que ya pasaron de fecha desaparecen solos.
 * Datos: data.assignments (entregas y exámenes, kind 'examen') y data.tasks (tareas).
 */
export default function SubjectAgenda({ data, update, subject = null, subjects = [] }) {
  const today = todayISO()
  const short = subject?.short ?? null // null = todas las asignaturas
  const colorOf = (c) => subjects.find((x) => x.short === c)?.color ?? '#9AA0A6'
  const [filter, setFilter] = useState('all') // all | entrega | examen | tarea
  const [form, setForm] = useState(null) // null cerrado · { id?, type, title, due }
  const upd = useRef(update)
  upd.current = update

  // Lo marcado en una visita anterior (o al salir de esta) pasa a hecho; los exámenes pasados también
  useEffect(() => {
    const commit = () => {
      const t = todayISO()
      const pastExam = (a) => a.kind === 'examen' && a.due < t && !a.done
      upd.current((d) => {
        const needA = (d.assignments ?? []).some((a) => (a.tick && !a.done) || pastExam(a))
        const needT = (d.tasks ?? []).some((x) => x.tick && !x.done)
        if (!needA && !needT) return d
        return {
          ...d,
          assignments: (d.assignments ?? []).map((a) => (pastExam(a) && !a.tick ? { ...a, done: true, doneAt: a.due } : a.tick && !a.done ? { ...a, done: true, doneAt: a.tickAt ?? t, tick: false, tickAt: null } : a)),
          tasks: (d.tasks ?? []).map((x) => (x.tick && !x.done ? { ...x, done: true, doneAt: x.tickAt ?? t, tick: false, tickAt: null } : x)),
        }
      })
    }
    commit()
    return commit
  }, [])

  // Todo junto, con su tipo
  const taskCourse = (t) => (t.courses?.length ? t.courses[0] : t.course)
  const items = [
    ...(data.assignments ?? []).filter((a) => !short || a.course === short).map((a) => ({ ...a, type: a.kind === 'examen' ? 'examen' : 'entrega' })),
    ...(data.tasks ?? []).filter((t) => !short || taskCourse(t) === short).map((t) => ({ ...t, type: 'tarea' })),
  ]
  const byDate = (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999')
  const live = items.filter((i) => !i.done && !i.tick && !(i.type === 'examen' && i.due < today)).sort(byDate)
  const ticked = items.filter((i) => !i.done && i.tick).sort(byDate)
  const count = (type) => live.filter((i) => i.type === type).length
  const shown = live.filter((i) => filter === 'all' || i.type === filter)
  const rows = shown

  const collection = (i) => (i.type === 'tarea' ? 'tasks' : 'assignments')
  const patch = (i, p) => update((d) => ({ ...d, [collection(i)]: (d[collection(i)] ?? []).map((x) => (x.id === i.id ? { ...x, ...p } : x)) }))
  const tick = (i) => patch(i, { tick: true, tickAt: today })
  const untick = (i) => patch(i, { tick: false, tickAt: null })
  const remove = (i) => update((d) => ({ ...d, [collection(i)]: (d[collection(i)] ?? []).filter((x) => x.id !== i.id) }))
  const openForm = (i) => setForm(i ? { id: i.id, type: i.type, title: i.title, due: i.due ?? '', course: short ?? (i.type === 'tarea' ? taskCourse(i) : i.course) ?? '' } : { type: filter === 'all' ? 'tarea' : filter, title: '', due: '', course: short ?? subjects[0]?.short ?? '' })

  const needsDate = form && form.type !== 'tarea'
  const canSave = form && form.title.trim() && (!needsDate || (form.due && form.course))
  const save = (e) => {
    e.preventDefault()
    if (!canSave) return
    const title = form.title.trim()
    const due = form.due || null
    const course = form.course || null
    if (form.type === 'tarea') {
      update((d) => ({ ...d, tasks: form.id ? (d.tasks ?? []).map((t) => (t.id === form.id ? { ...t, title, due, courses: course ? [course] : [], course } : t)) : [...(d.tasks ?? []), { id: crypto.randomUUID(), courses: course ? [course] : [], course, title, due, done: false }] }))
    } else {
      update((d) => ({ ...d, assignments: form.id ? (d.assignments ?? []).map((a) => (a.id === form.id ? { ...a, title, due, course } : a)) : [...(d.assignments ?? []), { id: crypto.randomUUID(), course, title, due, kind: form.type === 'examen' ? 'examen' : 'practica', done: false }] }))
    }
    setForm(null)
  }

  const daysText = (d) => { const n = daysUntil(d, today); return n < 0 ? `hace ${-n} d` : n === 0 ? 'hoy' : n === 1 ? 'mañana' : `${n} d` }

  return (
    <div className="ag">
      <div className="deliv-head">
        <h2 className="page-h2"><span className="dot-study" aria-hidden="true" />Pendiente</h2>
        <button className="icon-btn" onClick={() => (form ? setForm(null) : openForm(null))} aria-label="Añadir" title="Añadir"><Icon name={form ? 'close' : 'plus'} size={22} /></button>
      </div>

      <div className="ag-tiles" role="group" aria-label="Filtrar por tipo">
        {Object.entries(TYPES).map(([id, t]) => (
          <button key={id} type="button" className={`ag-tile ${filter === id ? 'on' : ''}`} style={{ background: soft(t.color, filter === id ? 50 : 28), color: t.ink }} aria-pressed={filter === id} onClick={() => setFilter(filter === id ? 'all' : id)} title={filter === id ? 'Quitar el filtro' : `Ver solo ${t.plural.toLowerCase()}`}>
            <b>{count(id)}</b><small>{t.plural}</small>
          </button>
        ))}
      </div>

      {form && (
        <form className="ag-form" onSubmit={save} onKeyDown={(e) => e.key === 'Escape' && setForm(null)}>
          {!form.id && (
            <span className="ag-types" role="group" aria-label="Tipo">
              {Object.entries(TYPES).map(([id, t]) => (
                <button key={id} type="button" className={form.type === id ? 'on' : ''} style={form.type === id ? { background: soft(t.color, 45), color: t.ink } : undefined} onClick={() => setForm({ ...form, type: id })}><Icon name={t.icon} size={14} />{t.label}</button>
              ))}
            </span>
          )}
          <input autoFocus value={form.title} maxLength={60} placeholder={form.type === 'tarea' ? 'Qué hay que hacer' : form.type === 'examen' ? 'Qué examen es' : 'Qué hay que entregar'} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-label="Título" />
          {!short && <Select value={form.course} label="Asignatura" onChange={(v) => setForm({ ...form, course: v })} options={[...(form.type === 'tarea' ? [{ value: '', label: 'Sin asignatura' }] : []), ...subjects.map((x) => ({ value: x.short, label: x.short, color: x.color }))]} />}
          <DatePicker value={form.due} onChange={(v) => setForm({ ...form, due: v })} label="Fecha" placeholder={needsDate ? 'Fecha' : 'Sin fecha'} color={TYPES[form.type].color} />
          <button className="icon-btn on" disabled={!canSave} aria-label="Guardar" title="Guardar"><Icon name="check" size={18} /></button>
        </form>
      )}

      <ul className="ag-list">
        {rows.map((i) => {
          const t = TYPES[i.type]
          const late = i.due && i.due < today
          return (
            <li key={`${i.type}-${i.id}`} className="ag-row" style={{ '--c': t.color }}>
              <button type="button" className={`ag-dot ${i.type === 'tarea' ? 'is-ring' : ''}`} style={i.type === 'tarea' ? { borderColor: t.color } : { background: t.color }} onClick={() => tick(i)} aria-label={`Marcar «${i.title}» como hecha`} title="Marcar como hecha">{i.type !== 'tarea' && <Icon name={t.icon} size={15} color="#fff" strokeWidth={2.4} />}</button>
              <span className="ag-t"><b className="w-ellipsis">{i.title}</b><small>{!short && <b className="ag-sub" style={{ background: colorOf(i.type === 'tarea' ? taskCourse(i) : i.course) }}>{(i.type === 'tarea' ? taskCourse(i) : i.course) || 'Sin asignatura'}</b>}{t.label}{i.due ? ` · ${formatShort(i.due)}` : ''}</small></span>
              <button type="button" className={`ag-state ${i.status === 'doing' ? 'is-doing' : ''}`} onClick={() => patch(i, { status: i.status === 'doing' ? 'todo' : 'doing' })} aria-label={`Cambiar el estado de «${i.title}»`} title="Cambiar de estado">{i.status === 'doing' ? 'En proceso' : 'Por hacer'}</button>
              {i.due && <span className={`ag-pill ${late ? 'is-late' : ''}`} style={late ? undefined : { background: soft(t.color, 30), color: t.ink }}>{daysText(i.due)}</span>}
              <button className="ag-ic" onClick={() => openForm(i)} aria-label={`Editar «${i.title}»`} title="Editar"><Icon name="pen" size={15} /></button>
              <button className="ag-ic" onClick={() => remove(i)} aria-label={`Eliminar «${i.title}»`} title="Eliminar"><Icon name="trash" size={15} /></button>
            </li>
          )
        })}
      </ul>
      {!rows.length && !form && <p className="muted">Nada pendiente.</p>}

      {ticked.length > 0 && !form && (
        <div className="deliv-done">
          <span className="deliv-title"><Icon name="check" size={14} strokeWidth={3} />Hechas</span>
          {ticked.map((i) => (
            <div key={`${i.type}-${i.id}`} className="deliv-row is-ticked" style={{ background: soft(TYPES[i.type].color, 42) }} role="button" tabIndex={0} onClick={() => untick(i)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); untick(i) } }} aria-label={`Recuperar «${i.title}»`} title="Toca para recuperarla">
              <span className="deliv-ic" style={{ background: TYPES[i.type].color }} aria-hidden="true"><Icon name="check" size={16} color="#fff" strokeWidth={3} /></span>
              <span className="deliv-name w-ellipsis">{TYPES[i.type].label} · {i.title}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
