import { useState } from 'react'
import Icon from '../../components/Icon.jsx'
import { daysUntil, formatShort, todayISO, addDays } from '../../lib/dates.js'
import { soft } from './helpers.js'

/** Tipos de tarjeta: color y etiqueta. */
const TYPES = {
  entrega: { label: 'Entrega', color: '#E84855', ink: '#B3261E' },
  examen: { label: 'Examen', color: '#3185FC', ink: '#1F6FEB' },
  tarea: { label: 'Tarea', color: '#2BAE66', ink: '#1E7A46' },
}
const COLS = [
  { id: 'todo', label: 'Por hacer', bg: '#ECEEF1', ink: '#202124' },
  { id: 'doing', label: 'En proceso', bg: '#E3EEFF', ink: '#1F6FEB' },
  { id: 'done', label: 'Hecho', bg: '#E5F6EC', ink: '#1E7A46' },
]

/**
 * Tablero de gestión: un carril por asignatura y tres columnas (Por hacer · En proceso · Hecho).
 * Las tarjetas son las tareas, entregas y exámenes; se arrastran entre columnas dentro de su carril.
 * Cada elemento guarda `status` ('todo' | 'doing'); «Hecho» es el done/tick de siempre (solo se ven los de los últimos 7 días).
 * Con «+» de una celda se crea una tarea rápida en esa asignatura y columna.
 */
export default function Board({ data, update, subjects }) {
  const today = todayISO()
  const [drag, setDrag] = useState(null) // { key, lane }
  const [over, setOver] = useState(null) // 'lane|col'
  const [adding, setAdding] = useState(null) // { lane, col, title }

  const taskCourse = (t) => (t.courses?.length ? t.courses[0] : t.course)
  const known = new Set(subjects.map((s) => s.short))
  const laneOf = (c) => (c && known.has(c) ? c : '')
  const items = [
    ...(data.assignments ?? []).map((a) => ({ ...a, type: a.kind === 'examen' ? 'examen' : 'entrega', lane: laneOf(a.course) })),
    ...(data.tasks ?? []).map((t) => ({ ...t, type: 'tarea', lane: laneOf(taskCourse(t)) })),
  ]
  const statusOf = (i) => (i.done || i.tick ? 'done' : i.status === 'doing' ? 'doing' : 'todo')
  const recent = (i) => statusOf(i) !== 'done' || (i.doneAt ?? i.tickAt ?? today) >= addDays(today, -7)
  const visible = items.filter(recent)
  const key = (i) => `${i.type}:${i.id}`
  const lanes = [...subjects.map((s) => ({ short: s.short, color: s.color })), ...(visible.some((i) => !i.lane) ? [{ short: '', name: 'Otras', color: '#80868B' }] : [])]

  const collection = (i) => (i.type === 'tarea' ? 'tasks' : 'assignments')
  const setStatus = (i, s) => update((d) => ({
    ...d,
    [collection(i)]: (d[collection(i)] ?? []).map((x) => (x.id !== i.id ? x : s === 'done'
      ? { ...x, status: 'done', done: true, doneAt: today, tick: false, tickAt: null }
      : { ...x, status: s, done: false, doneAt: null, tick: false, tickAt: null })),
  }))
  const remove = (i) => update((d) => ({ ...d, [collection(i)]: (d[collection(i)] ?? []).filter((x) => x.id !== i.id) }))
  const drop = (lane, col) => {
    const i = drag && visible.find((x) => key(x) === drag.key)
    setDrag(null); setOver(null)
    if (i && i.lane === lane && statusOf(i) !== col) setStatus(i, col)
  }
  const create = (e) => {
    e.preventDefault()
    if (!adding?.title.trim()) return
    const done = adding.col === 'done'
    update((d) => ({ ...d, tasks: [...(d.tasks ?? []), { id: crypto.randomUUID(), courses: adding.lane ? [adding.lane] : [], course: adding.lane || null, title: adding.title.trim(), due: null, status: adding.col, done, doneAt: done ? today : null }] }))
    setAdding(null)
  }
  const when = (d) => { const n = daysUntil(d, today); return n < 0 ? `hace ${-n} d` : n === 0 ? 'hoy' : n === 1 ? 'mañana' : n < 7 ? formatShort(d).split(' ')[0] : `${n} d` }

  const count = (c) => visible.filter((i) => statusOf(i) === c).length

  return (
    <div className="tablero">
      <div className="deliv-head">
        <h2 className="page-h2"><span className="dot-study" aria-hidden="true" />Tablero</h2>
      </div>
      <div className="bd-scroll">
        <div className="bd-grid">
          <span />
          {COLS.map((c) => <b key={c.id} className="bd-colh" style={{ color: c.ink }}>{c.label} <small>{count(c.id)}</small></b>)}
          {lanes.map((l) => (
            <div key={l.short || 'otras'} className="bd-lane">
              <span className="bd-name" style={{ background: l.color }}>{l.short || 'Otras'}</span>
              {COLS.map((c) => {
                const list = visible.filter((i) => i.lane === l.short && statusOf(i) === c.id).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
                const cell = `${l.short}|${c.id}`
                return (
                  <div key={c.id} className={`bd-cell ${over === cell ? 'is-over' : ''}`} style={{ background: soft(c.bg, 60) }}
                    onDragOver={(e) => { if (drag && drag.lane === l.short) { e.preventDefault(); setOver(cell) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) }}
                    onDrop={(e) => { e.preventDefault(); drop(l.short, c.id) }}>
                    {list.map((i) => (
                      <div key={key(i)} className={`bd-card ${drag?.key === key(i) ? 'is-dragging' : ''}`} draggable style={{ '--c': TYPES[i.type].color }}
                        onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', i.id); setDrag({ key: key(i), lane: l.short }) }} onDragEnd={() => { setDrag(null); setOver(null) }}>
                        <span className="bd-ct">{i.title}</span>
                        <span className="bd-meta">
                          <span className="bd-type" style={{ background: soft(TYPES[i.type].color, 30), color: TYPES[i.type].ink }}>{TYPES[i.type].label}</span>
                          {i.due && <small className={i.due < today && c.id !== 'done' ? 'is-late' : ''}>{when(i.due)}</small>}
                        </span>
                        <button type="button" className="ag-ic bd-x" onClick={() => remove(i)} aria-label={`Quitar «${i.title}»`} title="Quitar"><Icon name="trash" size={14} /></button>
                      </div>
                    ))}
                    {adding?.lane === l.short && adding.col === c.id
                      ? (
                        <form className="bd-add-form" onSubmit={create} onKeyDown={(e) => e.key === 'Escape' && setAdding(null)}>
                          <input autoFocus value={adding.title} maxLength={60} placeholder="Nueva tarea…" onChange={(e) => setAdding({ ...adding, title: e.target.value })} onBlur={() => !adding.title.trim() && setAdding(null)} aria-label="Nueva tarea" />
                        </form>
                      )
                      : <button type="button" className="bd-add" onClick={() => setAdding({ lane: l.short, col: c.id, title: '' })} aria-label={`Añadir tarea en ${l.short || 'Otras'}, ${c.label}`} title="Añadir tarea"><Icon name="plus" size={14} strokeWidth={2.6} /></button>}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      {!subjects.length && <p className="muted">Añade una asignatura para empezar el tablero.</p>}
    </div>
  )
}
