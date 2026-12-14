import { useState } from 'react'
import Icon from '../../components/Icon.jsx'
import { daysUntil, formatShort, todayISO, addDays } from '../../lib/dates.js'
import { soft } from './helpers.js'

/** Tipos de tarjeta: color y etiqueta. */
const TYPES = {
  entrega: { label: 'Entrega', plural: 'Entregas', icon: 'doc', color: '#E84855', ink: '#B3261E' },
  examen: { label: 'Examen', plural: 'Exámenes', icon: 'cap', color: '#3185FC', ink: '#1F6FEB' },
  tarea: { label: 'Tarea', plural: 'Tareas', icon: 'tasks', color: '#F59E0B', ink: '#B45309' },
}
const COLS = [
  { id: 'todo', label: 'Por hacer', bg: '#ECEEF1', ink: '#202124' },
  { id: 'doing', label: 'En proceso', bg: '#E3EEFF', ink: '#1F6FEB' },
  { id: 'done', label: 'Hecho', bg: '#E5F6EC', ink: '#1E7A46' },
]

/**
 * Tablero de gestión. A la izquierda, círculos: «Todo» (vista general) y uno por tipo (tareas, entregas, exámenes).
 * Cada vista tiene tres columnas (Por hacer · En proceso · Hecho); las tarjetas llevan la sigla de su asignatura si la tienen.
 * La vista general («Todo») muestra las tres columnas con todo mezclado; cada tarjeta lleva el icono de su tipo, como en «Pendiente».
 * Las tarjetas son las tareas, entregas y exámenes; se arrastran entre columnas.
 * Cada elemento guarda `status` ('todo' | 'doing'); «Hecho» es el done/tick de siempre (solo se ven los de los últimos 7 días).
 * Con «+» de una celda se crea una tarea rápida en esa asignatura y columna.
 */
export default function Board({ data, update, subjects }) {
  const today = todayISO()
  const [sel, setSelState] = useState(() => { try { const v = localStorage.getItem('boardSel'); return TYPES[v] ? v : '' } catch { return '' } }) // '' = general · 'tarea' | 'entrega' | 'examen'
  const setSel = (v) => { setSelState(v); try { localStorage.setItem('boardSel', v) } catch { /* sin almacenamiento */ } }
  const [dragKey, setDragKey] = useState(null)
  const [over, setOver] = useState(null)
  const [adding, setAdding] = useState(null) // { col, title }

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
  const cur = TYPES[sel] ? sel : null // tipo abierto (null = vista general)
  const colorOfLane = (short) => subjects.find((x) => x.short === short)?.color ?? '#80868B'

  const collection = (i) => (i.type === 'tarea' ? 'tasks' : 'assignments')
  const setStatus = (i, s) => update((d) => ({
    ...d,
    [collection(i)]: (d[collection(i)] ?? []).map((x) => (x.id !== i.id ? x : s === 'done'
      ? { ...x, status: 'done', done: true, doneAt: today, tick: false, tickAt: null }
      : { ...x, status: s, done: false, doneAt: null, tick: false, tickAt: null })),
  }))
  const remove = (i) => update((d) => ({ ...d, [collection(i)]: (d[collection(i)] ?? []).filter((x) => x.id !== i.id) }))
  const drop = (col) => {
    const i = dragKey && visible.find((x) => key(x) === dragKey)
    setDragKey(null); setOver(null)
    if (i && statusOf(i) !== col) setStatus(i, col)
  }
  const create = (e) => {
    e.preventDefault()
    if (!adding?.title.trim()) return
    const done = adding.col === 'done'
    update((d) => ({ ...d, tasks: [...(d.tasks ?? []), { id: crypto.randomUUID(), courses: [], course: null, title: adding.title.trim(), due: null, status: adding.col, done, doneAt: done ? today : null }] }))
    setAdding(null)
  }
  const when = (d) => { const n = daysUntil(d, today); return n < 0 ? `hace ${-n} d` : n === 0 ? 'hoy' : n === 1 ? 'mañana' : n < 7 ? formatShort(d).split(' ')[0] : `${n} d` }
  const byDate = (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999')

  // Una tarjeta; con `tag` lleva la sigla de su asignatura (vista general)
  const card = (i, { tag = false, drag = true } = {}) => (
    <div key={key(i)} className={`bd-card ${dragKey === key(i) ? 'is-dragging' : ''}`} draggable={drag} style={{ '--c': TYPES[i.type].color }}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', i.id); setDragKey(key(i)) }} onDragEnd={() => { setDragKey(null); setOver(null) }}>
      <span className="bd-ico" style={{ background: soft(TYPES[i.type].color, 30) }}><Icon name={TYPES[i.type].icon} size={17} color={TYPES[i.type].ink} strokeWidth={2} /></span>
      <span className="bd-body">
        <span className="bd-ct">{i.title}</span>
        <span className="bd-meta">
          {tag && i.lane && <span className="bd-type" style={{ background: colorOfLane(i.lane), color: '#fff' }}>{i.lane}</span>}
          <span className="bd-type" style={{ background: soft(TYPES[i.type].color, 30), color: TYPES[i.type].ink }}>{TYPES[i.type].label}</span>
          {i.due && <small className={i.due < today && statusOf(i) !== 'done' ? 'is-late' : ''}>{when(i.due)}</small>}
        </span>
      </span>
      <button type="button" className="ag-ic bd-x" onClick={() => remove(i)} aria-label={`Quitar «${i.title}»`} title="Quitar"><Icon name="trash" size={14} /></button>
    </div>
  )
  const columns = (list, { tag = false, canAdd = false, only = null } = {}) => {
    const cols = only ? COLS.filter((c) => only.includes(c.id)) : COLS
    return (
    <div className="bd-cols" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(190px, 1fr))`, minWidth: cols.length * 200 }}>
      {cols.map((c) => {
        const cl = list.filter((i) => statusOf(i) === c.id).sort(byDate)
        return (
          <div key={c.id} className="bd-colwrap">
            <b className="bd-colh" style={{ color: c.ink }}>{c.label} <small>{cl.length}</small></b>
            <div className={`bd-cell ${over === c.id ? 'is-over' : ''}`} style={{ background: soft(c.bg, 60) }}
              onDragOver={(e) => { if (dragKey) { e.preventDefault(); setOver(c.id) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) }} onDrop={(e) => { e.preventDefault(); drop(c.id) }}>
              {cl.map((i) => card(i, { tag }))}
              {canAdd && (adding?.col === c.id
                ? (
                  <form className="bd-add-form" onSubmit={create} onKeyDown={(e) => e.key === 'Escape' && setAdding(null)}>
                    <input autoFocus value={adding.title} maxLength={60} placeholder="Nueva tarea…" onChange={(e) => setAdding({ ...adding, title: e.target.value })} onBlur={() => !adding.title.trim() && setAdding(null)} aria-label="Nueva tarea" />
                  </form>
                )
                : <button type="button" className="bd-add" onClick={() => setAdding({ col: c.id, title: '' })} aria-label={`Añadir tarea en ${c.label}`} title="Añadir tarea"><Icon name="plus" size={14} strokeWidth={2.6} /></button>)}
            </div>
          </div>
        )
      })}
    </div>
    )
  }


  return (
    <div className="tablero">
      <div className="deliv-head">
        <h2 className="page-h2"><span className="dot-study" aria-hidden="true" />Planificador</h2>
      </div>
      <div className="bd-layout">
        <nav className="bd-rail" aria-label="Asignaturas">
          <button type="button" className={`bd-circ ${!cur ? 'on' : ''}`} style={{ background: '#202124' }} onClick={() => { setSel(''); setAdding(null) }} aria-pressed={!cur} title="Todo">Todo</button>
          {Object.entries(TYPES).map(([id, t]) => (
            <button key={id} type="button" className={`bd-circ ${cur === id ? 'on' : ''}`} style={{ background: t.color, '--ring': `${t.color}66` }} onClick={() => { setSel(id); setAdding(null) }} aria-pressed={cur === id} title={t.plural}><Icon name={t.icon} size={20} color="#FFFFFF" strokeWidth={2.2} /></button>
          ))}
        </nav>
        <div className="bd-main">
          {cur ? (
            <>
              <b className="bd-title" style={{ color: TYPES[cur].ink }}>{TYPES[cur].plural}</b>
              {columns(visible.filter((i) => i.type === cur), { tag: true, canAdd: cur === 'tarea' })}
            </>
          ) : (
            columns(visible, { tag: true })
          )}
        </div>
      </div>
      {!subjects.length && <p className="muted">Añade una asignatura para empezar el planificador.</p>}
    </div>
  )
}
