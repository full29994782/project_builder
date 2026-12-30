import assert from 'node:assert/strict'
import test from 'node:test'
import { chatExamples, validScreen, requestChat } from '../src/ai.ts'
import { newSession } from '../src/editor.ts'
import { createSamples } from '../src/samples.ts'
import { formValues } from '../../skeleton/frontend/src/records.ts'
import { resourceSource, workbookType } from '../../skeleton/frontend/src/resources.ts'
import { confirmWorkbook, previewWorkbook } from '../../skeleton/frontend/src/workbook.ts'

const signal = new AbortController().signal
const access = { token: 'mock', denied: () => {} }
const field = { name: 'content', label: '내용', type: 'textarea', required: false }
const entity = {
  name: 'notes', label: '메모', path: '/notes', fields: [field],
  permissions: { admin: { read: true, write: true }, user: { read: false, write: false } },
}
const block = (id, type, extras = {}) => ({ id, type, text: '', items: [], columns: [], rows: [], targetPageId: '', ...extras })
const input = block('input', 'input', { field, style: { height: 240, background: '#EAF2FF' } })
const form = block('form', 'form', { fields: [field], action: { type: 'create', target: 'notes' } })
const submit = block('submit', 'button', { text: '저장', action: { type: 'submit', target: 'form' } })
const upload = block('import', 'xlsx', { entity: 'notes', mapping: [{ column: '내용', field: 'content' }] })
const group = block('card', 'layout', { layout: 'card', children: [input, form, submit, upload] })
function example() {
  const screen = newSession().screen
  screen.entities = [structuredClone(entity)]
  screen.pages.push({ id: 'write', path: '/admin/write', title: '작성', menuLabel: '작성', blocks: [structuredClone(group)] })
  screen.activePageId = 'write'
  return screen
}

test('독립 입력과 순수 미리보기에는 저장 엔티티가 필요하지 않으며 허용된 스타일과 동작만 받는다', () => {
  const screen = newSession().screen
  screen.pages[0].blocks.push(input, block('sheet', 'xlsx'), block('pick', 'input', { field: { ...field, type: 'file' } }))
  assert.deepEqual(chatExamples('admin', screen), ['입력한 내용을 저장할 수 있게 해줘'])
  assert.ok(!chatExamples('user', screen).some(text => text.includes('저장')))
  const modal = block('modal', 'layout', { layout: 'modal', children: [block('text', 'text')] })
  screen.pages[0].blocks.push(modal, block('open', 'button', { action: { type: 'openModal', target: 'modal' } }))
  assert.ok(validScreen(screen, 'user'))
  for (const style of [
    { height: 23 }, { width: 101 }, { color: 'url(example)' }, { background: 'white' }, { radius: 65 },
    { fontSize: 9 }, { tone: 'plain' }, { align: 'left' }, { onClick: 'execute' }, { gap: null }, [],
  ]) {
    const value = structuredClone(screen)
    value.pages[0].blocks[0].style = style
    assert.equal(validScreen(value, 'user'), false)
  }
  for (const change of [
    { type: 'openModal', target: 'input' }, { type: 'navigate', target: 'https://example.org' },
    { type: 'submit', target: 'input' }, { type: 'execute', target: 'modal' },
  ]) {
    screen.pages[0].blocks.at(-1).action = change
    assert.equal(validScreen(screen, 'user'), false)
  }
})

test('중첩된 입력·저장·매핑·경로의 유효성과 역할 권한을 함께 확인한다', () => {
  assert.equal(validScreen(example(), 'admin'), true)
  for (const change of [
    s => { s.entities[0].permissions.user.write = true },
    s => { s.entities[0].permissions.admin.read = false },
    s => { s.entities[0].permissions.admin.write = false },
    s => { s.entities[0].fields[0].name = 'constructor' },
    s => { s.entities[0].path = '/admin/notes' },
    s => { s.entities.push(entity) }, s => { s.entities = [] },
    s => { s.pages[0].path = '/admin/other' },
    s => { s.pages.push({ ...s.pages[1], blocks: [], id: 'copy' }) },
    (s, b) => { b[0].field.name = '__proto__' }, (s, b) => { b[0].id = b[2].id },
    (s, b) => { b[1].fields = [] }, (s, b) => { b[1].action.target = 'notices' },
    (s, b) => { b[2].targetPageId = 'home' }, (s, b) => { b[2].action.target = 'card' },
    (s, b) => { b[3].mapping[0].column = ' ' }, (s, b) => { b[3].mapping[0].field = 'wrong' },
    (s, b) => { b.push({ ...upload, id: 'other' }) }, (s, b) => { b[3].mapping = null },
    (s, b) => { b[1].fields[0].type = 'file' }, (s, b) => { b[1].fields[0].required = true },
    (s, b) => { b[0].script = 'run()' }, (s, b) => { b[1].action.code = 'sql' },
  ]) {
    const screen = example()
    change(screen, screen.pages[1].blocks[0].children)
    assert.equal(validScreen(screen, 'admin'), false, String(change))
  }
  for (const path of ['/notes', '/admin/admin', '/admin/api', '/admin/a/b', '/admin/..', '/admin/%2f', '//host']) {
    const screen = example()
    screen.pages[1].path = path
    assert.equal(validScreen(screen, 'admin'), false)
    assert.equal(validScreen(screen, 'user'), false)
  }
})

test('검증을 통과하지 못한 서버 응답을 폐기하고 토큰 보고는 한 번만 반영한다', async t => {
  const screens = { user: newSession().screen, admin: example() }
  const invalid = example()
  invalid.pages[1].blocks[0].children[1].action.type = 'execute'
  const report = t.mock.fn()
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    status: 'applied', role: 'admin', summary: '저장', applied: ['저장'], question: null, deferred: [],
    screen: invalid, model: 'gpt-5', usage: { input_tokens: 10, output_tokens: 2, total_tokens: 12 },
  }))
  await assert.rejects(requestChat('admin', screens, '저장해줘', null, null, signal, report), /형식/)
  assert.deepEqual(screens.admin, example())
  assert.equal(report.mock.callCount(), 1)
  assert.equal(report.mock.calls[0].arguments[0].latest.total_tokens, 12)
})

const product = { ...entity, name: 'products', path: '/products', label: '상품', fields: [
  { name: 'name', label: '상품명', required: true, type: 'text', unique: true, maxLength: 12 },
  { name: 'price', label: '가격', required: true, type: 'number', min: 0 },
  { name: 'category', label: '종류', required: false, type: 'select', options: ['도서', '문구'] },
  { name: 'available', label: '판매', required: false, type: 'checkbox' },
  { name: 'released', label: '출시일', required: false, type: 'date' },
] }
const values = { name: ' 연필 ', price: '0', available: 'false', released: '2026-12-29', category: ' ' }
test('형식별 필수값·범위·날짜·선택지를 검사하고 중복 샘플은 일괄 추가하지 않는다', () => {
  for (const invalid of [{ name: ' ' }, { price: '-1' }, { released: '2026-02-31' }, { category: '외부' }]) {
    assert.throws(() => formValues(product.fields, { ...values, ...invalid }))
  }
  assert.throws(() => formValues([{ ...product.fields[3], required: true }], values))
  const samples = createSamples().forEntity(product)
  assert.throws(() => samples.insert([values, values]), /중복/)
  assert.equal(samples.insert([values]), 1)
  assert.throws(() => samples.insert([values]), /중복/)
})

test('생성 앱의 CRUD는 서버 권한과 타입을 지키고 사용자 읽기에 인증을 섞지 않는다', async t => {
  const requests = []
  const row = { id: 7, updated_at: new Date().toISOString(), name: '연필', price: 0, category: null,
    available: false, released: '2026-12-29' }
  const privateSource = resourceSource(product)
  const admin = resourceSource(product, access)
  const publicSource = resourceSource({ ...product, permissions: { ...product.permissions, user: { read: true, write: false } } })
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push([init.method, url, init.body && JSON.parse(init.body)])
    assert.equal(init.headers.has('Authorization'), url.startsWith('/api/admin/'))
    assert.equal(init.credentials, 'omit')
    assert.equal(init.cache, 'no-store')
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    return Response.json(url.includes('?') ? { items: [row], total: 1 } : row)
  })
  await assert.rejects(privateSource.read(7, signal), /권한/)
  await assert.rejects(publicSource.save(undefined, values, false, signal), /권한/)
  const saved = await admin.save(undefined, values, false, signal)
  assert.equal(saved.values.price, '0')
  await admin.save(saved, values, false, signal)
  assert.deepEqual(await publicSource.list({ text: 'A B' }, signal), [saved])
  assert.deepEqual(await admin.read(7, signal), saved)
  await admin.remove(7, signal)
  const { id, updated_at, ...input } = row
  assert.deepEqual(requests, [
    ['POST', '/api/admin/products', input], ['PUT', '/api/admin/products/7', input],
    ['GET', '/api/products?q=A+B', undefined], ['GET', '/api/admin/products/7', undefined],
    ['DELETE', '/api/admin/products/7', undefined],
  ])
})

test('엑셀 샘플은 미리보기와 확정 시점을 분리하고 오류 행이나 잘못된 파일을 저장하지 않는다', async t => {
  const sample = createSamples().forEntity(entity)
  const runtime = { samples: () => sample }
  const file = new File(['data'], 'sample.xlsx')
  const target = { entity, mapping: upload.mapping }
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/api/xlsx/preview')
    assert.equal(init.headers.has('Authorization'), false)
    assert.equal(init.body, file)
    return Response.json({ columns: ['내용'], rows: [['예시']], total: 1 })
  })
  await assert.rejects(previewWorkbook(new File(['x'], 'fake.txt'), target, runtime, signal))
  await assert.rejects(previewWorkbook(new File([new Uint8Array(2 ** 21 + 1)], 'large.xlsx'), target, runtime, signal))
  const sheet = await previewWorkbook(file, target, runtime, signal)
  const source = sample({ path: '/admin/notes', search: { fields: ['content'] } })
  assert.deepEqual(await source.list({ text: '' }), [])
  await assert.rejects(confirmWorkbook(file, { ...sheet, valid: false }, target, runtime, signal))
  assert.equal(await confirmWorkbook(file, sheet, target, runtime, signal), 1)
  assert.equal((await source.list({ text: '' }))[0].values.content, '예시')
  assert.equal(fetch.mock.callCount(), 1)
})

test('관리자 미리보기와 확정은 원본 파일을 같은 보호 경로로 보내고 실패 시 성공으로 처리하지 않는다', async t => {
  const target = { entity, mapping: upload.mapping }
  const file = new File(['data'], 'sample.xlsx')
  const paths = []
  let status = 200
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    paths.push(path)
    assert.equal(init.headers.has('Authorization'), true)
    assert.equal(init.headers.get('Content-Type'), workbookType)
    assert.equal(init.body, file)
    if (status !== 200) return Response.json({ detail: 'duplicate_value' }, { status })
    return Response.json(path.endsWith('preview')
      ? { valid: true, total: 1, rows: [{ row: 2, values: { content: '줄' }, errors: [] }] }
      : { inserted: 1 })
  })
  await assert.rejects(previewWorkbook(file, target, {}, signal), /권한/)
  const sheet = await previewWorkbook(file, target, { access }, signal)
  assert.deepEqual(paths, ['/api/admin/notes/import/preview'])
  status = 409
  await assert.rejects(confirmWorkbook(file, sheet, target, { access }, signal), /중복/)
  status = 200
  assert.equal(await confirmWorkbook(file, sheet, target, { access }, signal), 1)
  assert.equal(paths.at(-1), '/api/admin/notes/import/confirm')
})

test('관리자 세션 거절은 입력값이나 서버 응답을 노출하지 않고 로그인으로 복귀시킨다', async t => {
  const denied = t.mock.fn()
  const source = resourceSource(entity, { ...access, denied })
  let status = 401
  t.mock.method(globalThis, 'fetch', async () => Response.json({ detail: 'private' }, { status }))
  await assert.rejects(source.read(1, signal), /만료/)
  status = 403
  await assert.rejects(source.read(1, signal), /권한/)
  assert.equal(denied.mock.callCount(), 2)
  assert.ok(denied.mock.calls.every(call => !call.arguments[0].includes('private')))
})
