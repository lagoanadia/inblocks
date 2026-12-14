import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/Icon.jsx'
import DatePicker from '../../components/DatePicker.jsx'
import Select from '../../components/Select.jsx'
import { daysUntil, formatShort, todayISO } from '../../lib/dates.js'
import { soft } from './helpers.js'

/** Tipos del widget: color, icono y etiqueta. */
const TYPES = {
  entrega: { label: 'Entrega', plural: 'Entregas', icon: 'doc', color: '#E84855', ink: '#B3261E' },
  examen: { label: 'Examen', plural: 'Exámenes', icon: 'cap', color: '#3185FC', ink: '#1F6FEB' },
  tarea: { label: 'Tarea', plural: 'Tareas', icon: 'tasks', color: '#F59E0B', ink: '#B45309' },
}

/**
 * Entregas, exámenes y tareas en un solo widget: de UNA asignatura (`subject`) o de todas (sin `subject`, con la sigla en cada fila).
 * Cada fila lleva su estado (Por hacer / En proceso), el mismo que usa el Tablero.
 * Tamaño grande (`grouped`): tres grupos (entregas, exámenes, tareas), cada uno con su contador y, debajo, sus filas por fecha.
 * Tamaño pequeño: tres contadores que filtran y una lista mezclada por fecha.
 * El círculo de color marca como hecho: queda abajo en «Hechas» (se recupera con un toque) y al salir de la pantalla pasa a hecho de verdad.
 * Los exámenes que ya pasaron de fecha desaparecen solos.
 * El lápiz y la papelera de cada fila solo salen con el + de arriba abierto.
 * Datos: data.assignments (entregas y exámenes, kind 'examen') y data.tasks (tareas).
 */
export default function SubjectAgenda({ data, update, subject = null, subjects = [], grouped = false }) {
  const today = todayISO()
  const short = subject?.short ?? null // null = todas las asignaturas
  const colorOf = (c) => subjects.find((x) => x.short === c)?.color ?? '#9AA0A6'
  const [form, setForm] = useState(null) // null cerrado · { id?, type, title, due }
  const [filter, setFilter] = useState('all') // tamaño pequeño: all | entrega | examen | tarea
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

  const course = (i) => (i.type === 'tarea' ? taskCourse(i) : i.course) || null // asignatura solo si la has puesto tú
  const collection = (i) => (i.type === 'tarea' ? 'tasks' : 'assignments')
  const patch = (i, p) => update((d) => ({ ...d, [collection(i)]: (d[collection(i)] ?? []).map((x) => (x.id === i.id ? { ...x, ...p } : x)) }))
  const tick = (i) => patch(i, { tick: true, tickAt: today })
  const untick = (i) => patch(i, { tick: false, tickAt: null })
  const remove = (i) => update((d) => ({ ...d, [collection(i)]: (d[collection(i)] ?? []).filter((x) => x.id !== i.id) }))
  const openForm = (i) => setForm(i ? { id: i.id, type: i.type, title: i.title, due: i.due ?? '', course: short ?? (i.type === 'tarea' ? taskCourse(i) : i.course) ?? '' } : { type: !grouped && filter !== 'all' ? filter : 'tarea', title: '', due: '', course: short ?? subjects[0]?.short ?? '' })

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

  // Una fila; en la lista mezclada (tamaño pequeño) lleva también la palabra del tipo
  const row = (i, withType) => {
    const t = TYPES[i.type]
    const late = i.due && i.due < today
    return (
      <li key={`${i.type}-${i.id}`} className="ag-row" style={{ '--c': t.color }}>
        <button type="button" className="ag-dot is-sq" style={{ background: soft(t.color, 30) }} onClick={() => tick(i)} aria-label={`Marcar «${i.title}» como hecha`} title="Marcar como hecha"><Icon name={t.icon} size={19} color={t.ink} strokeWidth={2} /></button>
        <span className="ag-t"><b className="w-ellipsis">{i.title}</b>{(withType || i.due) && <small>{withType ? TYPES[i.type].label : ''}{withType && i.due ? ' · ' : ''}{i.due ? formatShort(i.due) : ''}</small>}</span>
        {i.due && <span className={`ag-pill ${late ? 'is-late' : ''}`} style={late ? undefined : { background: soft(t.color, 30), color: t.ink }}>{daysText(i.due)}</span>}
        {!short && course(i) && <span className="ag-sig" style={{ background: colorOf(course(i)) }}>{course(i)}</span>}
        {form && <button className="ag-ic" onClick={() => openForm(i)} aria-label={`Editar «${i.title}»`} title="Editar"><Icon name="pen" size={15} /></button>}
        {form && <button className="ag-ic" onClick={() => remove(i)} aria-label={`Eliminar «${i.title}»`} title="Eliminar"><Icon name="trash" size={15} /></button>}
      </li>
    )
  }

  const daysText = (d) => { const n = daysUntil(d, today); return n < 0 ? `hace ${-n} d` : n === 0 ? 'hoy' : n === 1 ? 'mañana' : `${n} d` }

  return (
    <div className="ag">
      <div className="deliv-head">
        <h2 className="page-h2"><span className="dot-study" aria-hidden="true" />Pendiente</h2>
        <button className="icon-btn" onClick={() => (form ? setForm(null) : openForm(null))} aria-label="Añadir" title="Añadir"><Icon name={form ? 'close' : 'plus'} size={22} /></button>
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

      {grouped ? (
        <div className="ag-groups">
        {Object.entries(TYPES).map(([id, tp]) => {
          const list = live.filter((i) => i.type === id)
          return (
            <section key={id} className="ag-group" aria-label={tp.plural}>
              <div className="ag-tile" style={{ background: soft(tp.color, 28), color: tp.ink }}><b>{list.length}</b><small>{tp.plural}</small></div>
              <ul className="ag-list">
          {list.map((i) => row(i, false))}
              </ul>
            </section>
          )
        })}
      </div>
      ) : (
      <>
        <div className="ag-tiles" role="group" aria-label="Filtrar por tipo">
          {Object.entries(TYPES).map(([id, t]) => (
            <button key={id} type="button" className={`ag-tile ${filter === id ? 'on' : ''}`} style={{ background: soft(t.color, filter === id ? 50 : 28), color: t.ink }} aria-pressed={filter === id} onClick={() => setFilter(filter === id ? 'all' : id)} title={filter === id ? 'Quitar el filtro' : `Ver solo ${t.plural.toLowerCase()}`}>
              <b>{live.filter((i) => i.type === id).length}</b><small>{t.plural}</small>
            </button>
          ))}
        </div>
        <ul className="ag-list">{live.filter((i) => filter === 'all' || i.type === filter).map((i) => row(i, true))}</ul>
        {!live.length && !form && <p className="muted">Nada pendiente.</p>}
      </>
      )}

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
