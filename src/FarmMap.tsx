import { Fragment, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { Farm } from './farm'
import { Boxes, Check, House, Move, Plus, Rotate, X } from './icons'
import { layoutError, mapItems, mapSize } from './layout'
import type { MapItem, Position } from './layout'

type Props = {
  farm: Farm
  scope: string
  onAdd: () => void
  onSave: (scope: string, item: string, position: Position, operationId: string) => Promise<void>
  title?: string
  selectedId?: string
  onSelect?: (item: MapItem) => void
}

type Gesture = {
  pointerId: number
  mode: 'move' | 'resize'
  initial: Position
  clientX: number
  clientY: number
  cellWidth: number
  cellHeight: number
}

const clamp = (value: number, max: number, min = 0) => Math.min(max, Math.max(min, value))

export function FarmMap({ farm, scope, onAdd, onSave, title, selectedId, onSelect }: Props) {
  const board = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const [editing, setEditing] = useState(false)
  const [editId, setEditId] = useState('')
  const selected = editing ? editId : selectedId
  const [draft, setDraft] = useState<Position>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [operationId, setOperationId] = useState('')
  const items = mapItems(farm, scope)
  const item = items.find(entry => entry.id === selected)
  const { columns, rows } = mapSize(scope)
  const others = items.flatMap(entry => entry.id !== selected && entry.position ? [entry.position] : [])
  const issue = draft ? layoutError(scope, draft, others) : ''
  const farmView = scope === 'farm'

  function update(position?: Position) {
    setDraft(position)
    setError('')
    setOperationId(position ? crypto.randomUUID() : '')
  }

  function choose(entry: MapItem) {
    if (busy) return
    if (!editing) {
      onSelect?.(entry)
      return
    }
    if (editId === entry.id) return
    if (draft && !window.confirm('เปลี่ยนรายการโดยไม่บันทึกผังที่กำลังแก้ไข?')) return
    setEditId(entry.id)
    update(entry.position ?? { x: 0, y: 0, width: 1, length: 1 })
  }

  function finishEditing() {
    setEditing(false)
    setEditId('')
    update()
  }

  function place(x: number, y: number) {
    if (draft && !busy) update({ ...draft, x, y })
  }

  function startGesture(event: PointerEvent<HTMLButtonElement>, mode: Gesture['mode'], position: Position) {
    if (!draft || busy || gesture.current || event.button !== 0 || !event.isPrimary) return
    const cell = board.current?.querySelector('.map-cell')?.getBoundingClientRect()
    if (!cell?.width || !cell.height) return
    event.preventDefault()
    board.current?.setPointerCapture(event.pointerId)
    gesture.current = {
      mode, pointerId: event.pointerId, initial: position,
      clientX: event.clientX, clientY: event.clientY,
      cellWidth: cell.width, cellHeight: cell.height,
    }
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const state = gesture.current
    if (!state || state.pointerId !== event.pointerId) return
    const { initial } = state
    const dx = Math.round((event.clientX - state.clientX) / state.cellWidth)
    const dy = Math.round((event.clientY - state.clientY) / state.cellHeight)
    const position = state.mode === 'move'
      ? { ...initial, x: clamp(initial.x + dx, columns - initial.width), y: clamp(initial.y + dy, rows - initial.length) }
      : { ...initial, width: clamp(initial.width + dx, columns - initial.x, 1), length: clamp(initial.length + dy, rows - initial.y, 1) }
    if (draft && Object.entries(position).some(([key, value]) => draft[key as keyof Position] !== value)) update(position)
  }

  function finishGesture(event: PointerEvent<HTMLDivElement>) {
    const state = gesture.current
    if (!state || state.pointerId !== event.pointerId) return
    if (event.type === 'pointerup') drag(event)
    else update(state.initial)
    gesture.current = null
  }

  async function save() {
    if (!draft || !item || issue || busy) return
    setBusy(true)
    setError('')
    try {
      await onSave(scope, item.id, draft, operationId)
      finishEditing()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'บันทึกผังไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  function moveWithKeys(event: KeyboardEvent<HTMLButtonElement>, position: Position) {
    if (!draft || busy) return
    const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
    const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
    if (!dx && !dy) return
    event.preventDefault()
    update(event.shiftKey
      ? { ...position, width: clamp(position.width + dx, columns - position.x, 1), length: clamp(position.length + dy, rows - position.y, 1) }
      : { ...position, x: clamp(position.x + dx, columns - position.width), y: clamp(position.y + dy, rows - position.length) })
  }
  function renderItem(entry: MapItem) {
    const editing = entry.id === selected && !!draft
    const insideGrid = draft && !layoutError(scope, draft, [])
    const position = editing && insideGrid ? draft : entry.position
    if (!position) return null
    const Icon = entry.kind === 'warehouse' ? Boxes : House
    const gridArea = { gridColumn: (position.x + 1) + ' / span ' + position.width, gridRow: (position.y + 1) + ' / span ' + position.length }
    return <Fragment key={entry.id}><button
      className={['map-item', entry.kind, entry.id === selected ? 'map-selected' : '', position.width === 1 || position.length === 1 ? 'map-compact' : '', editing ? 'map-moving' : '', editing && issue ? 'map-invalid' : ''].join(' ')}
      type="button"
      aria-pressed={entry.id === selected}
      title={entry.name}
      style={gridArea}
      onPointerDown={editing ? event => startGesture(event, 'move', position) : undefined}
      onKeyDown={editing ? event => moveWithKeys(event, position) : undefined}
      onClick={() => choose(entry)}>
      <Icon size={20}/><strong>{entry.name}</strong>
    </button>{editing && <button type="button" className="map-resize" style={gridArea} title="ลากเพื่อปรับขนาด" aria-hidden="true" tabIndex={-1} onPointerDown={event => startGesture(event, 'resize', position)} />}</Fragment>
  }

  return <section className="panel farm-map">
    <div className="section-head"><div><h2>{title ?? (farmView ? 'แผนผังฟาร์ม' : 'แผนผังคอก')}</h2><small>{columns} × {rows} ช่อง</small></div>
    </div>
    <div className="map-viewport">
      <div className="map-toolbar" role="group" aria-label="เครื่องมือจัดผัง">
        {editing && <>
          <button type="button" className="secondary" title="หมุน 90°" aria-label="หมุน 90°"
            disabled={busy || !draft} onClick={() => draft && update({ ...draft, width: draft.length, length: draft.width })}><Rotate size={17}/></button>
          <button type="button" className="secondary" title="ยกเลิกการจัดผัง" aria-label="ยกเลิกการจัดผัง"
            disabled={busy} onClick={finishEditing}><X size={17}/></button>
        </>}
        <button type="button" className="secondary" title={farmView ? 'เพิ่มโรงเรือน' : 'เพิ่มคอก'}
          aria-label={farmView ? 'เพิ่มโรงเรือน' : 'เพิ่มคอก'} disabled={editing} onClick={onAdd}><Plus size={18}/></button>
        <button type="button" className={editing ? 'primary' : 'secondary'}
          title={editing ? 'ยืนยันการจัดตำแหน่ง' : 'จัดตำแหน่ง'}
          aria-label={editing ? 'ยืนยันการจัดตำแหน่ง' : 'จัดตำแหน่ง'} aria-busy={busy}
          disabled={busy || (editing ? !draft || !!issue : !items.length)}
          onClick={() => editing ? void save() : setEditing(true)}>
          {editing ? <Check size={18}/> : <Move size={18}/>}
        </button>
      </div>
      <div className="map-scroll">
      <div className="map-board" ref={board} onPointerMove={drag} onPointerUp={finishGesture} onPointerCancel={finishGesture} onLostPointerCapture={finishGesture} style={{ gridTemplateColumns: 'repeat(' + columns + ', minmax(0, 1fr))', gridTemplateRows: 'repeat(' + rows + ', minmax(0, 1fr))' }}>
        {Array.from({ length: columns * rows }, (_, index) => {
          const x = index % columns, y = Math.floor(index / columns)
          const style = { gridColumn: x + 1, gridRow: y + 1 }
          return draft
            ? <button className="map-cell editable" key={index} style={style} type="button" tabIndex={-1} aria-label={'วางที่คอลัมน์ ' + (x + 1) + ' แถว ' + (y + 1)} onClick={() => place(x, y)}/>
            : <div className="map-cell" key={index} style={style} aria-hidden="true"/>
        })}
        {items.map(renderItem)}
      </div>
    </div>
      {editing && !draft && <div className="map-warning map-pick" role="status">เลือกพื้นที่ที่จะจัดตำแหน่ง</div>}
      {(issue || error) && <div className="map-warning" role="alert">{issue || error}</div>}
    </div>
    {items.some(entry => !entry.position) && <div className="map-unplaced"><strong>รอจัดตำแหน่ง</strong><div className="actions">{items.filter(entry => !entry.position).map(entry => <button key={entry.id} className="secondary" onClick={() => choose(entry)}>{entry.name}</button>)}</div></div>}
  </section>
}








