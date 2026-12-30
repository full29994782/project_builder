import assert from 'node:assert/strict'
import test from 'node:test'
import { chatExamples, requestChat, validScreen } from '../src/ai.ts'
import { applyTurn, newSession, undoTurn } from '../src/editor.ts'
import { projectScreens, defaults } from '../src/projects.ts'
import { createSamples } from '../src/samples.ts'
import { emptyFilter, formValues } from '../../skeleton/frontend/src/records.ts'
import { noticeSource } from '../../skeleton/frontend/src/notices.ts'

const signal = new AbortController().signal
const request = '관리자 화면에서는 공지를 관리할 수 있어야해'
const follow = '상태 필터 옆에 초기화 버튼을 두고 메뉴명을 공지 관리센터로 바꿔줘'
const admin = {
  id: 'notice-management', title: '공지 관리', menuLabel: '공지 관리', blocks: [],
  kind: 'manage', entity: 'notices', path: '/admin/notices', source: 'sample',
  fields: [
    ['id', 'ID', 'number', false], ['title', '제목', 'text', true], ['body', '본문', 'textarea', true],
    ['status', '상태', 'status', false], ['created_at', '생성일', 'datetime', false],
    ['updated_at', '최종 수정일', 'datetime', false], ['published_at', '게시일', 'datetime', false],
  ].map(([name, label, type, required]) => ({ name, label, type, required })),
  search: { fields: ['title', 'body'], status: true, resetPosition: 'end' },
  columns: ['title', 'status', 'updated_at'], form: ['title', 'body'],
  actions: ['create', 'update', 'delete', 'publish', 'unpublish'],
  transitions: [
    { from: 'draft', action: 'publish', to: 'published' },
    { from: 'published', action: 'unpublish', to: 'unpublished' },
    { from: 'unpublished', action: 'publish', to: 'published' },
  ],
}
const user = { ...admin, id: 'notices', title: '공지사항', menuLabel: '공지사항', path: '/notices',
  search: { ...admin.search, status: false }, columns: ['title', 'published_at'], form: [], actions: [], transitions: [] }
const screens = { user: newSession().screen, admin: newSession().screen }
const screen = page => ({ ...newSession().screen, activePageId: page.id, pages: [...newSession().screen.pages, structuredClone(page)] })
const response = { role: 'admin', status: 'applied', screen: screen(admin), summary: '공지 관리 추가',
  applied: ['공지 관리'], deferred: [], question: null, model: 'gpt-5', usage: null }
const sms = { item: '문자 발송', reason: '발송 서비스가 연결되지 않았습니다.', next: '발송 서비스를 연결하세요.' }
const chat = (role, target, text, previous = null, flags) => requestChat(role, target, text, previous, null, signal, () => {}, flags)

test('역할별 요청 예시는 현재 화면에 있는 공지와 거래처 페이지에 맞춰 바뀐다', () => {
  const publish = '게시된 공지사항 목록과 상세 화면을 만들어줘'
  const guide = '홈에 이용 안내 목록을 추가해줘'
  const link = '공지사항으로 이동하는 버튼을 만들어줘'
  const filter = '공지 관리에 제목 검색과 게시 상태 필터를 넣어줘'
  const partners = '거래처 관리 화면 만들어줘'
  assert.deepEqual(chatExamples('user', screens.user), [publish, guide])
  assert.deepEqual(chatExamples('admin', screens.admin), [request, partners])

  const renamed = { id: 'custom', title: '소식', menuLabel: '새 소식' }
  const notices = screen({ ...user, ...renamed })
  notices.activePageId = 'home'
  assert.deepEqual(chatExamples('user', notices), [guide, link])
  assert.deepEqual(chatExamples('admin', screen({ ...admin, ...renamed })), [filter, partners])
  assert.deepEqual(chatExamples('user', screen({ ...renamed, title: '공지사항', blocks: [] })), [publish, guide, link])
  assert.deepEqual(chatExamples('admin', screen({ ...renamed, title: '공지 관리', blocks: [] })), [request, partners])
  assert.deepEqual(chatExamples('admin', screen({ ...admin, entity: 'partners', path: '/admin/partners' })), [request])
  assert.deepEqual(chatExamples('user', screens.user), [publish, guide])
})

test('원문 1회와 후속 요청에 두 최신 화면과 선택 역할의 직전 대화만 보낸다', async t => {
  const calls = []
  let result = response
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/api/ai/chat')
    calls.push(JSON.parse(init.body))
    return Response.json(result)
  })
  const first = await chat('user', screens, request)
  assert.deepEqual(calls, [{ role: 'user', screens, request, previous: null, include_admin: true, include_user: true }])
  const turn = { request, summary: first.summary, pageId: first.screen.activePageId }
  const context = { ...screens, admin: first.screen }
  const renamed = { ...admin, menuLabel: '공지 관리센터', search: { ...admin.search, resetPosition: 'afterStatus' } }
  result = { ...response, screen: screen(renamed) }
  const next = await chat('admin', context, follow, turn)
  assert.equal(next.screen.activePageId, first.screen.activePageId)
  assert.deepEqual(calls[1].screens, context)
  assert.deepEqual(calls[1].previous, { request, summary: first.summary })
  result = { ...response, role: 'user', screen: screen(user), summary: '공지 조회 추가', applied: ['공지사항'] }
  const read = await chat('admin', { ...context, admin: next.screen }, '사용자에게도 게시한 공지를 보여줘')
  assert.equal(read.role, 'user')
  assert.equal(read.screen.pages[1].path, '/notices')
  assert.deepEqual(screens.admin, newSession().screen)
})

test('부분 적용은 항목별 사유와 다음 행동이 있어야 하고, 확인 필요와 복원을 구분한다', async t => {
  const text = '공지 관리와 문자 발송을 추가해줘'
  let result = { ...response, status: 'partial', deferred: [sms] }
  t.mock.method(globalThis, 'fetch', async () => Response.json(result))
  const partial = await chat('user', screens, text)
  assert.deepEqual(partial.deferred, [sms])
  const initial = newSession()
  const applied = applyTurn(initial, partial.screen, { request: text, summary: partial.summary, deferred: partial.deferred })
  assert.deepEqual(undoTurn(applied), initial)
  const flags = { include_admin: false, include_user: true }
  await assert.rejects(chat('user', screens, text, null, flags), /형식/)
  const question = '관리자를 포함할까요?'
  result = { ...response, screen: screens.admin, status: 'needs_confirmation', question, applied: [],
    pending: { id: 'first', request, question, proposal: question, role: 'admin', pageId: 'home', screenHash: 'mock' } }
  assert.equal((await chat('user', screens, request, null, flags)).status, 'needs_confirmation')
  for (const invalid of [
    { status: 'partial' }, { status: 'partial', deferred: [{ ...sms, next: ' ' }] },
    { status: 'needs_confirmation', question: '대상은?' }, { applied: [] }, { deferred: [sms] },
    { status: 'partial', deferred: [sms], question: '보류?' }, { sql: 'unknown' }, { role: 'user' },
  ]) {
    result = { ...response, ...invalid }
    await assert.rejects(chat('user', screens, text), /형식/)
  }
})

test('경로·권한·필드와 전환을 검증하고 등록하지 않은 코드, 샘플 글과 중복 대상을 거부한다', () => {
  assert.ok(validScreen(screen(admin), 'admin'))
  assert.ok(validScreen(screen(user), 'user'))
  assert.ok(!validScreen(screen(admin), 'user'))
  assert.ok(!validScreen(screen(user), 'admin'))
  for (const change of [
    p => { p.path = '/admin/other' }, p => { p.entity = 'other' }, p => { p.source = 'db' },
    p => { p.fields[1].required = false }, p => { p.search.fields = ['bad'] }, p => { p.form = ['id'] },
    p => { p.columns.push('title') }, p => { p.actions.push('execute') }, p => { p.transitions[0].to = 'draft' },
    p => { p.search.script = 'unknown' }, p => { p.records = [] }, p => { p.blocks = [null] },
  ]) {
    const value = screen(admin)
    change(value.pages[1])
    assert.equal(validScreen(value, 'admin'), false)
  }
  const duplicate = screen(admin)
  duplicate.pages.push({ ...admin, id: 'copy' })
  assert.equal(validScreen(duplicate, 'admin'), false)
  const selected = projectScreens({ ...defaults, include_admin: false }, { user: screen(user), admin: screen(admin) })
  assert.deepEqual(selected.screens.admin, screens.admin)
  assert.equal(selected.screens.user.pages[1].source, 'sample')
  assert.equal(Object.keys(selected.screen).length, 6)
})

test('샘플은 등록·조회·수정·게시 중지·재게시·삭제와 검색을 두 화면이 공유하고 새 세션은 초기화한다', async () => {
  const samples = createSamples()
  const manage = samples.notices(admin)
  const read = samples.notices(user)
  const fields = admin.fields.filter(field => admin.form.includes(field.name))
  assert.throws(() => formValues(fields, { title: '  ', body: '본문' }), /제목/)
  assert.throws(() => formValues(fields, { title: '제목', body: '\n' }), /본문/)
  const values = formValues(fields, { title: '  독립 공지 ', body: ' 공통 Sample ', id: '1' })
  assert.deepEqual(values, { title: '독립 공지', body: '공통 Sample' })
  let item = await manage.save(undefined, values, false)
  const { id } = item
  const find = status => manage.list({ text: 'sample', status })
  assert.deepEqual(await find('draft'), [item])
  await assert.rejects(read.read(id))
  await assert.rejects(read.remove(id))
  await assert.rejects(read.save(undefined, values, true))
  item = await manage.save(item, { ...values, title: '수정' }, false)
  item = await manage.transition(item, 'publish')
  assert.deepEqual(await read.read(id), item)
  assert.deepEqual(await find('draft'), [])
  item = await manage.transition(item, 'unpublish')
  await assert.rejects(read.read(id))
  item = await manage.transition(item, 'publish')
  assert.deepEqual(await samples.notices({ ...admin, menuLabel: '변경' }).read(id), item)
  await manage.remove(id)
  await assert.rejects(read.read(id))
  for (const row of await manage.list(emptyFilter)) await manage.remove(row.id)
  assert.deepEqual(await manage.list(emptyFilter), [])
  assert.equal((await createSamples().notices(admin).list(emptyFilter)).length, 2)
})

test('생성 앱은 실제 공지 API에만 쓰고 공개 요청에는 관리자 인증 정보와 미게시 글이 없다', async t => {
  const now = new Date().toISOString()
  const notice = { id: 1, title: '제목', body: '본문', status: 'draft', created_at: now, updated_at: now, published_at: null }
  const auth = { token: 'mock', denied: t.mock.fn() }
  const manage = noticeSource(auth)
  const read = noticeSource()
  const requests = []
  let failure
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    const isAdmin = path.startsWith('/api/admin/')
    assert.equal(init.headers.has('Authorization'), isAdmin)
    assert.equal(init.cache, 'no-store')
    assert.equal(init.credentials, 'omit')
    requests.push([init.method, path, init.body && JSON.parse(init.body)])
    if (failure) return Response.json({ detail: 'private' }, { status: failure })
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    if (init.method === 'GET' && !path.endsWith('/1')) return Response.json({ items: [notice], total: 1 })
    return Response.json(notice)
  })
  assert.equal(manage.sample, false)
  const values = { title: '제목', body: '본문' }
  const item = await manage.save(undefined, values, false, signal)
  await manage.save(item, values, true, signal)
  await manage.list({ text: 'A B', status: 'draft' }, signal)
  await manage.transition(item, 'publish', signal)
  await manage.transition(item, 'unpublish', signal)
  await manage.remove(1, signal)
  assert.deepEqual(requests, [
    ['POST', '/api/admin/notices', { ...values, publish: false }],
    ['PUT', '/api/admin/notices/1', { ...values, publish: true }],
    ['GET', '/api/admin/notices?q=A+B&status=draft', undefined],
    ['POST', '/api/admin/notices/1/publish', undefined],
    ['POST', '/api/admin/notices/1/unpublish', undefined],
    ['DELETE', '/api/admin/notices/1', undefined],
  ])
  await assert.rejects(read.remove(1, signal), /관리자/)
  await assert.rejects(read.list(emptyFilter, signal), /응답/)
  await assert.rejects(read.read(1, signal), /응답/)
  failure = 503
  await assert.rejects(manage.save(undefined, values, true, signal), /DB 설정과 마이그레이션이 필요합니다/)
  for (failure of [401, 403]) await assert.rejects(manage.read(1, signal), /만료|권한/)
  assert.equal(auth.denied.mock.callCount(), 2)
})
