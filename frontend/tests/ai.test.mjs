import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addReport, fields, readModel, readTokens, requestChat, requestModels, validScreen, requestProposal, saveModel, saveTokens,
  selectFields, suggestFields, StaleConfirmationError,
} from '../src/ai.ts'
import {
  applyTurn, askConfirmation, closeConfirmation, initialSettings, lastChange, manualEdit, newSession, undoTurn,
} from '../src/editor.ts'

test('변경할 항목을 추천하고 사용자가 선택한 화면 값만 추린다', () => {
  assert.deepEqual(suggestFields('제목만 바꿔줘'), ['title'])
  assert.deepEqual(suggestFields('인사말을 숨겨줘'), ['showGreeting'])
  assert.deepEqual(suggestFields('프로필 숨기고 메뉴 접어줘'), ['showProfile', 'collapsed'])
  assert.deepEqual(suggestFields('게시판 추가'), [])
  const extra = { ...initialSettings, db_password: 'fake', path: '/', project_name: 'fake' }
  assert.deepEqual(selectFields(extra, [...fields, 'path', 'project_name', 'db_password']), initialSettings)
})

test('선택한 값만 전송하며 변경안은 원본과 별도로 반환한다', async t => {
  const settings = { ...initialSettings, other: 'unrelated' }
  const proposal = { status: 'ok', changes: { title: '가상 홈' } }
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/api/ai/screen')
    assert.equal(init.method, 'POST')
    assert.equal(init.redirect, 'error')
    assert.deepEqual(JSON.parse(init.body), { instruction: '제목 변경', screen: { title: '홈' } })
    return Response.json(proposal)
  })
  const actual = await requestProposal('제목 변경', settings, ['title'], new AbortController().signal)
  assert.deepEqual(actual, proposal)
  assert.equal(settings.title, '홈')
  assert.equal(fetch.mock.callCount(), 1)
})

const usage = { input_tokens: 1250, output_tokens: 300, total_tokens: 1550 }
const model = 'gpt-6.3-astra'
const empty = { latest: null, total: null, model: null, limit: null }

test('응답마다 한 번만 집계하고 거절된 변경안도 확인된 사용량을 반영한다', async t => {
  const limit = { remaining_tokens: 0, limit_tokens: 20000, reset_at_ms: Date.now() + 60000 }
  const answer = { model, usage: { ...usage, extra: 'private' }, rate_limit: { ...limit, extra: 'private' } }
  const reports = []
  const fetch = t.mock.method(globalThis, 'fetch')
  const send = () => requestProposal('제목', initialSettings, ['title'], new AbortController().signal,
    null, report => reports.push(report))
  for (const status of ['ok', 'partial', 'unsupported']) {
    fetch.mock.mockImplementation(async () => Response.json({ ...answer, status, changes: {}, extra: 'private' }))
    assert.deepEqual(await send(), { status, changes: {} })
    assert.deepEqual(reports.at(-1), { latest: usage, model, limit })
  }
  fetch.mock.mockImplementation(async () => Response.json({ ...answer, code: 'refused' }, { status: 502 }))
  await assert.rejects(send(), /거절/)
  assert.deepEqual(reports.at(-1), { latest: usage, model, limit: null })
  fetch.mock.mockImplementation(async () => { throw new Error('private') })
  await assert.rejects(send(), /연결/)
  assert.equal(fetch.mock.callCount(), 5)
  assert.equal(reports.length, 5)
  assert.deepEqual(reports.reduce(addReport, empty), {
    ...empty, total: { input_tokens: 5000, output_tokens: 1200, total_tokens: 6200 },
  })
})

test('한도 만료·누락과 잘못된 수치는 추정하지 않고 모델 불일치와 늦은 응답을 차단한다', async t => {
  const limit = { remaining_tokens: 5, limit_tokens: 10, reset_at_ms: Date.now() + 60000 }
  const answer = { status: 'ok', changes: {}, model, usage, rate_limit: limit }
  const fetch = t.mock.method(globalThis, 'fetch')
  const reports = []
  async function send(data, controller = new AbortController()) {
    fetch.mock.mockImplementation(async () => Response.json({ ...answer, ...data }))
    await requestProposal('제목', initialSettings, ['title'], controller.signal, model,
      report => reports.push(report))
    return reports.at(-1)
  }
  for (const rate_limit of [null, {}, { ...limit, reset_at_ms: Date.now() - 1 }, { ...limit, remaining_tokens: 11 },
    { ...limit, remaining_tokens: -1 }, { ...limit, remaining_tokens: 'private' }]) {
    assert.deepEqual(await send({ rate_limit }), { latest: usage, model, limit: null })
  }
  for (const bad of [undefined, {}, { ...usage, total_tokens: 0 }, { ...usage, output_tokens: '300' },
    { ...usage, input_tokens: -1 }, { ...usage, output_tokens: true }, { ...usage, total_tokens: 2 ** 53 }]) {
    assert.deepEqual(await send({ usage: bad }), { latest: null, model, limit })
  }
  for (const bad of ['private', 'gpt-4.1']) {
    assert.deepEqual(await send({ model: bad }), { latest: usage, model: null, limit: null })
  }
  const controller = new AbortController()
  controller.abort()
  const before = reports.length
  await send({}, controller).catch(() => {})
  assert.equal(reports.length, before)
})

test('새로고침용 저장소는 숫자만 보존하고 손상·접근 거부 시에도 집계를 계속한다', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
    else delete globalThis.sessionStorage
  })
  const limit = { remaining_tokens: 3, limit_tokens: 4, reset_at_ms: Date.now() + 60000 }
  const report = { model, latest: usage, limit }
  const first = addReport(empty, report)
  let stored = null
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: () => stored, setItem: (_, value) => { stored = value },
  } })
  assert.deepEqual(readTokens(), empty)
  saveTokens({ ...first, latest: { ...usage, extra: 'private' } })
  assert.deepEqual(JSON.parse(stored), { latest: usage, total: usage })
  assert.deepEqual(readTokens(), { ...empty, latest: usage, total: usage })
  const next = addReport(readTokens(), report)
  assert.equal(next.total.total_tokens, 3100)
  saveTokens({ ...next, latest: null })
  assert.deepEqual(readTokens(), { ...empty, total: next.total })
  for (stored of ['{', 'null', '{"total":-1}', JSON.stringify({ latest: usage, total: { ...usage, total_tokens: 0 } })]) {
    assert.deepEqual(readTokens(), empty)
  }
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('denied') } })
  assert.deepEqual(readTokens(), empty)
  assert.doesNotThrow(() => saveTokens(first))
  assert.equal(addReport(first, report).total.total_tokens, 3100)
})

test('선택 외 변경과 잘못된 형식을 거부하고 오류 본문을 노출하지 않는다', async t => {
  const fetch = t.mock.method(globalThis, 'fetch')
  const invalid = [
    { status: 'ok', changes: { greeting: '반갑습니다' } },
    { status: 'ok', changes: { title: '홈', path: '/new' } },
    { status: 'ok', changes: { title: 123 } },
    { status: 'unsupported', changes: { title: '제목' } },
    { status: 'ok', changes: [] },
    { status: 'unknown' },
  ]
  for (const result of invalid) {
    fetch.mock.mockImplementation(async () => Response.json(result))
    await assert.rejects(requestProposal('제목 변경', initialSettings, ['title'], new AbortController().signal), /편집 범위/)
  }
  for (const [code, expected] of Object.entries({
    no_key: /설정되지/, limit: /한도/, auth: /인증/, timeout: /시간/, refused: /거절/,
    incomplete: /끝까지/, model_unavailable: /AI 설정/, model_unsupported: /기본 모델/, unknown: /로컬 API/,
  })) {
    fetch.mock.mockImplementation(async () => Response.json({ code, message: 'private' }, { status: 502 }))
    await assert.rejects(requestProposal('제목 변경', initialSettings, ['title'], new AbortController().signal),
      error => expected.test(error.message) && !error.message.includes('private'))
  }
})

test('직접 고른 ID만 저장하고 기본값 복원 시 요청과 저장소에서 제거한다', async t => {
  const storage = new Map()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) })
    return Response.json({ status: 'ok', changes: {} })
  })
  const generate = () => requestProposal('제목', initialSettings, ['title'], new AbortController().signal, readModel())
  assert.equal(readModel(), null)
  const model = 'gpt-6.3-astra'
  saveModel(model)
  assert.deepEqual([...storage.values()], [model])
  await generate()
  const [key] = storage.keys()
  storage.set(key, 'private')
  await assert.rejects(generate(), /AI 설정/)
  assert.throws(() => saveModel('private'), /AI 설정/)
  saveModel(null)
  assert.equal(storage.size, 0)
  await generate()
  const url = '/api/ai/screen'
  const body = { instruction: '제목', screen: { title: '홈' } }
  assert.deepEqual(requests, [{ url, body: { ...body, model } }, { url, body }])
})

test('로컬 기본값과 계정 조회를 구분하고 모델 목록이나 오류로 임의 정보를 표시하지 않는다', async t => {
  const signal = new AbortController().signal
  const models = ['gpt-6.3-astra', 'gpt-5.4-mini']
  const data = { default_model: models[0], models: null, code: null }
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.method, 'GET')
    assert.equal(init.body, undefined)
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    if (url === '/api/ai/models') return Response.json(data)
    assert.equal(url, '/api/ai/models?check=true')
    return Response.json({ ...data, models, extra: 'private' })
  })
  assert.deepEqual(await requestModels(false, signal), { defaultModel: models[0], models: null, error: '' })
  assert.deepEqual(await requestModels(true, signal), { defaultModel: models[0], models, error: '' })
  fetch.mock.mockImplementation(async () => Response.json({ ...data, code: 'no_key', message: 'private' }))
  assert.match((await requestModels(true, signal)).error, /설정되지/)
  for (const bad of [null, data, { ...data, models: ['private'] }, { ...data, default_model: 'private', models }]) {
    fetch.mock.mockImplementation(async () => Response.json(bad))
    await assert.rejects(requestModels(true, signal), error => /목록/.test(error.message) && !error.message.includes('private'))
  }
})

function exampleScreen() {
  const screen = newSession().screen
  const block = { id: 'info', type: 'text', text: '안내', items: [], columns: [], rows: [], targetPageId: '' }
  screen.activePageId = 'news'
  screen.pages.push({ id: 'news', title: '소식', menuLabel: '새 소식', blocks: [
    block,
    { ...block, id: 'list', type: 'list', items: ['하나', '둘'] },
    { ...block, id: 'table', type: 'table', columns: ['날짜', '시간'], rows: [['월', '오전']] },
    { ...block, id: 'back', type: 'button', targetPageId: 'home' },
  ] })
  return screen
}

test('긴 대화는 대상 역할과 최신 화면, 바로 전 요청·요약만 한 번 전송한다', async t => {
  const screen = exampleScreen()
  const request = '메뉴와 표 추가\n' + '가'.repeat(4000)
  const previous = { request: '지난 요청', summary: '결과' }
  const reports = []
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/api/ai/chat')
    assert.equal(init.method, 'POST')
    assert.equal(init.redirect, 'error')
    assert.deepEqual(JSON.parse(init.body), { role: 'admin', request, previous, screen, model })
    return Response.json({ screen, summary: '요약', usage, model })
  })
  const result = await requestChat('admin', screen, request, { ...previous, notes: '제외' }, model,
    new AbortController().signal, report => reports.push(report))
  assert.deepEqual(result, { screen, summary: '요약' })
  assert.equal(fetch.mock.callCount(), 1)
  assert.deepEqual(reports, [{ latest: usage, model, limit: null }])
})

test('페이지·블록 ID, 표, 홈 및 메뉴 연결 오류가 하나라도 있으면 전체 응답을 거부한다', async t => {
  const fetch = t.mock.method(globalThis, 'fetch')
  const original = exampleScreen()
  assert.ok(validScreen(original))
  for (const mutate of [
    s => s.pages.shift(), s => s.pages.push(s.pages[0]), s => { s.activePageId = 'gone' },
    s => { s.title = '불일치' }, s => { s.pages[0].code = 'unknown' },
    s => { s.pages[1].id = s.activePageId = 'https://example.invalid' },
    s => { s.pages[0].blocks.push(s.pages[1].blocks[0]) },
    s => { s.pages[1].blocks[2].rows[0].pop() },
    s => { s.pages[1].blocks[2].columns = [] },
    s => { s.pages[1].blocks[3].targetPageId = 'missing' },
    s => { s.pages[1].blocks[1].type = 'html' }, s => { s.pages[1].blocks[1].items = [3] },
    s => { s.pages[1].blocks[0].rows = [[]] }, s => { s.pages[0] = null },
  ]) {
    const screen = exampleScreen()
    mutate(screen)
    fetch.mock.mockImplementation(async () => Response.json({ screen, summary: '잘못된 변경' }))
    await assert.rejects(requestChat('user', original, '수정', null, null, new AbortController().signal, () => {}), /형식/)
    assert.deepEqual(original, exampleScreen())
  }
})

test('미지원·일부 변경·한도 오류와 늦은 응답은 화면에 전달하지 않는다', async t => {
  const fetch = t.mock.method(globalThis, 'fetch')
  const send = (signal = new AbortController().signal) =>
    requestChat('user', newSession().screen, '수정', null, null, signal, () => {})
  for (const status of ['unsupported', 'partial']) {
    fetch.mock.mockImplementation(async () => Response.json({ screen: exampleScreen(), summary: '설명', status }))
    await assert.rejects(send(), /처리할 수 없/)
  }
  for (const code of ['limit', 'context_length_exceeded', 'too_large']) {
    fetch.mock.mockImplementation(async () => Response.json({ code, message: 'private' }, { status: 422 }))
    await assert.rejects(send(), error => /한도/.test(error.message) && !error.message.includes('private'))
  }
  const controller = new AbortController()
  fetch.mock.mockImplementation(async () => {
    controller.abort()
    return Response.json({ screen: exampleScreen(), summary: '지연됨' })
  })
  await assert.rejects(send(controller.signal), { name: 'AbortError' })
})

test('역할별 묶음 되돌리기는 페이지 순서와 연결, 직전 대화를 복원하고 이후 수동 편집을 유지한다', () => {
  const admin = newSession()
  const first = applyTurn(newSession(), exampleScreen(), { request: '추가', summary: '페이지 추가' })
  const changed = exampleScreen()
  changed.pages.reverse()
  changed.pages[0].blocks.splice(0, 2)
  changed.pages[0].blocks[1].targetPageId = ''
  const second = applyTurn(first, changed, { request: '삭제', summary: '두 블록 삭제' })
  const undone = undoTurn(manualEdit(second, { title: '편집한 이름', collapsed: true }))
  assert.deepEqual(undone.turns, first.turns)
  assert.equal(undone.screen.pages[1].title, '편집한 이름')
  assert.deepEqual(undone.screen.pages[1].blocks, first.screen.pages[1].blocks)
  assert.equal(undone.screen.collapsed, true)
  assert.equal(undoTurn(undone), undone)
  assert.deepEqual(admin, newSession())
})

const prompt = {
  id: 'first', request: '모의:안내확인',
  question: '실제 엑셀 업로드 기능 대신 업로드 방법과 엑셀 양식 예시를 안내하는 페이지를 만들어 드릴까요?',
  proposal: '업로드 방법과 엑셀 양식 예시를 담은 안내 페이지 추가',
  role: 'user', pageId: 'home', screenHash: 'mock',
}

test('질문과 재질문은 시간순으로 남고 초안·대기와 마지막 적용 내역은 독립적이다', () => {
  const initial = newSession()
  const first = askConfirmation({ ...initial, draft: '새 초안' }, prompt.request, prompt, [])
  assert.equal(first.draft, '새 초안')
  assert.equal(first.undo, null)
  assert.equal(lastChange(first), null)
  const next = { ...prompt, id: 'next', question: '예시만 넣을까요?' }
  const follow = askConfirmation({ ...first, draft: '' }, '방법은 빼줘', next, [])
  assert.deepEqual(follow.turns.map(turn => [turn.request, turn.question]), [
    [prompt.request, prompt.question], ['방법은 빼줘', next.question],
  ])
  assert.equal(follow.confirmation.pending, next)
  assert.equal(first.confirmation.pending, prompt)
  const refused = closeConfirmation(follow, '화면을 변경하지 않았습니다.', '아니요')
  assert.equal(refused.confirmation, undefined)
  assert.equal(refused.screen, initial.screen)
  assert.equal(lastChange(refused), null)
  assert.equal(refused.turns.at(-1).request, '아니요')
  assert.equal(closeConfirmation(refused, '취소'), refused)

  const applied = applyTurn(follow, exampleScreen(), { request: prompt.request, answer: '네', summary: '예시 추가' })
  assert.equal(applied.confirmation, undefined)
  const later = askConfirmation(applied, '다른 요청', { ...prompt, request: '다른 요청', pageId: 'news' }, [])
  assert.equal(lastChange(later).request, prompt.request)
  const undone = undoTurn(later)
  assert.equal(undone.screen, initial.screen)
  assert.equal(undone.confirmation, undefined)
  assert.equal(lastChange(undone), null)
  assert.deepEqual(undone.turns.map(turn => turn.request).filter(Boolean), [prompt.request, '방법은 빼줘', '네', '다른 요청'])
})

test('답변에만 서버의 확인 원본과 활성 ID를 전송하며 이전 요청·요약에 단독 답변을 넣지 않는다', async t => {
  const screens = { user: newSession().screen, admin: newSession().screen }
  const base = { role: 'user', screen: screens.user, summary: '확인', applied: [], deferred: [] }
  const pending = { ...prompt, id: 'second', question: '양식만 넣을까요?' }
  let response = { ...base, status: 'needs_confirmation', question: pending.question, pending }
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    calls.push(JSON.parse(init.body))
    return Response.json(response)
  })
  const previous = { request: prompt.request, answer: '예', summary: '안내 추가' }
  const send = (request, answer) => requestChat('user', screens, request, previous, null,
    new AbortController().signal, () => {}, undefined, answer)
  const answer = { pending: prompt, activeId: prompt.id }
  const result = await send('방법은 빼줘', answer)
  assert.deepEqual(result.pending, pending)
  assert.deepEqual(calls[0], {
    role: 'user', request: '방법은 빼줘', screens, previous: null, include_admin: true, include_user: true,
    pending: prompt, active_confirmation_id: prompt.id,
  })
  response = { ...base, status: 'unchanged', question: null, summary: '화면을 변경하지 않았습니다.' }
  assert.equal((await send('아니요', { pending, activeId: pending.id })).status, 'unchanged')
  await assert.rejects(send('새 요청'), /형식/)
  assert.deepEqual(calls[2], {
    role: 'user', request: '새 요청', screens, include_admin: true, include_user: true,
    previous: { request: prompt.request, summary: '안내 추가' },
  })
})

test('확인 응답 형식과 활성 질문을 검사하고 409 만료와 재시도 가능한 오류를 구분한다', async t => {
  const screens = { user: newSession().screen, admin: newSession().screen }
  const next = { ...prompt, id: 'second' }
  const response = {
    role: 'user', screen: screens.user, status: 'needs_confirmation', summary: '확인', question: prompt.question,
    applied: [], deferred: [], pending: next,
  }
  const fetch = t.mock.method(globalThis, 'fetch')
  const send = (activeId = prompt.id) => requestChat('user', screens, '네', null, null,
    new AbortController().signal, () => {}, undefined, { pending: prompt, activeId })
  await assert.rejects(send('other'), StaleConfirmationError)
  assert.equal(fetch.mock.callCount(), 0)
  for (const invalid of [
    { pending: undefined }, { pending: prompt }, { pending: { ...next, proposal: ' ' } },
    { pending: { ...next, request: '다른 요청' } }, { pending: { ...next, question: '다른 질문' } },
    { pending: { ...next, pageId: 'other' } }, { pending: { ...next, role: 'admin' } },
    { pending: { ...next, extra: '허용 안 됨' } }, { pending: { ...next, screenHash: '' } },
    { role: 'admin', status: 'applied', applied: ['화면 추가'], question: null, pending: undefined },
    { status: 'unchanged', question: null, applied: ['잘못된 변경'], pending: undefined },
  ]) {
    fetch.mock.mockImplementation(async () => Response.json({ ...response, ...invalid }))
    await assert.rejects(send(), /형식/)
  }
  fetch.mock.mockImplementation(async () => Response.json({ code: 'busy' }, { status: 409 }))
  await assert.rejects(send(), /잠시/)
  fetch.mock.mockImplementation(async () => Response.json({ code: 'stale_confirmation' }, { status: 409 }))
  await assert.rejects(send(), StaleConfirmationError)
})
