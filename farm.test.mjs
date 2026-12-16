import assert from 'node:assert/strict'
import test from 'node:test'
import { apply, dayOf, estimateDays, inventory, seed } from './src/farm.ts'

test('moving a pig preserves its identifier and history', () => {
  let farm = seed()
  farm = apply(farm, { id: 'note', type: 'pig-note', pig: 'demo-0', note: 'ติดตามอาการ' })
  farm = apply(farm, { id: 'move', type: 'move', pig: 'demo-0', pen: 'B1' })
  assert.equal(farm.pigs.find(p => p.id === 'demo-0').pen, 'B1')
  assert.deepEqual(farm.entries.filter(e => e.pig === 'demo-0').map(e => e.type), ['pig-note', 'move'])
})

test('feed issue records historical weighted cost once and rejects an overdraw', () => {
  let farm = seed()
  farm = apply(farm, { id: 'receive', type: 'receive', feed: 'grower', kg: '100', cost: '2100' })
  const issue = { id: 'issue', type: 'issue', feed: 'grower', kg: '24', pen: 'A2' }
  farm = apply(farm, issue)
  assert.deepEqual(inventory(farm, 'grower'), { kg: 576, rate: 16, value: 9216 })
  assert.equal(farm.entries.at(-1).cost, -384)
  assert.equal(farm.entries.at(-1).pen, 'A2')
  assert.equal(apply(farm, issue), farm)
  assert.throws(() => apply(farm, { ...issue, id: 'too-big', kg: '577' }))
  assert.equal(inventory(farm, 'grower').kg, 576)
})

test('depleting stock clears rounding residue', () => {
  let farm = { ...seed(), entries: [] }
  farm = apply(farm, { id: 'r', type: 'receive', feed: 'grower', kg: '3', cost: '1' })
  for (const id of ['a', 'b', 'c']) farm = apply(farm, { id, type: 'issue', feed: 'grower', kg: '1', pen: 'A1' })
  assert.deepEqual(inventory(farm, 'grower'), { kg: 0, rate: 0, value: 0 })
})

test('stock forecast needs three usage days and uses the seven-day window', () => {
  const now = new Date()
  const farm = seed()
  assert.equal(estimateDays(farm, 'grower', now), null)
  for (let i = 0; i < 3; i++) {
    farm.entries.push({ id: 'u' + i, type: 'issue', feed: 'grower', kg: -50, cost: -750, note: '', day: dayOf(new Date(now.getTime() - i * 86400000)) })
  }
  assert.equal(estimateDays(farm, 'grower', now), 350 * 7 / 150)
})

test('map positions persist across changes and invalid writes leave the layout intact', async () => {
  const { mapItems, warehouseId } = await import('./src/layout.ts')
  let farm = seed()
  const original = mapItems(farm, 'farm')
  const warehouse = original.find(item => item.id === warehouseId)
  const action = { id: 'rotate', type: 'layout', scope: 'farm', item: warehouseId, x: String(warehouse.position.x), y: String(warehouse.position.y), width: String(warehouse.position.length), length: String(warehouse.position.width + 1) }
  farm = apply(farm, action)
  assert.equal(farm.layouts.farm[warehouseId].length, 4)
  assert.deepEqual(mapItems(farm, 'farm').find(item => item.id === 'north').position, original[0].position)
  assert.equal(apply(farm, action), farm)
  assert.throws(() => apply(farm, { ...action, id: 'overlap', x: String(original[0].position.x), y: String(original[0].position.y) }), /ทับ/)
  assert.throws(() => apply(farm, { ...action, id: 'outside', width: '17' }), /นอกขอบ/)
  assert.throws(() => apply(farm, { ...action, id: 'bad-coord', x: '1.5' }), /จำนวนเต็ม/)
  assert.throws(() => apply(farm, { ...action, id: 'wrong-scope', scope: 'south', item: 'A1' }), /ไม่พบรายการ/)
  const pen = { ...action, id: 'resize-pen', scope: 'north', item: 'A1', x: '1', y: '1', width: '4', length: '3' }
  farm = apply(farm, pen)
  assert.deepEqual(farm.layouts.north.A1, { x: 1, y: 1, width: 4, length: 3 })
  assert.equal(farm.layouts.farm[warehouseId].length, 4)
  assert.equal(farm.pigs[0].pen, 'A1')
})
