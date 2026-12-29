import assert from 'node:assert/strict'
import test from 'node:test'
import { changePassword, login, passwordError, verify } from '../../skeleton/frontend/src/auth.ts'

const admin = { id: 7, username: 'sample', role: 'admin', must_change_password: false }
const issued = { access_token: 'mock-token', token_type: 'bearer', user: admin }
const signal = new AbortController().signal

test('생성 앱은 로그인을 마치고 서버에서 현재 관리자 권한을 확인한다', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    calls.push(path)
    assert.equal(init.credentials, 'omit')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    if (path === '/api/auth/login') {
      assert.equal(init.method, 'POST')
      assert.equal(init.headers.has('Authorization'), false)
      assert.deepEqual(JSON.parse(init.body), { username: admin.username, password: 'sample-input' })
      return Response.json(issued)
    }
    assert.equal(init.method, 'GET')
    assert.equal(init.headers.get('Authorization'), 'Bearer ' + issued.access_token)
    return Response.json(admin)
  })
  assert.deepEqual(await login(admin.username, 'sample-input', signal),
    { token: issued.access_token, id: admin.id, changeRequired: false })
  assert.deepEqual(calls, ['/api/auth/login', '/api/auth/me'])
})

test('첫 로그인은 비밀번호 변경만 허용하고 기존 토큰이 거절되면 세션을 종료한다', async t => {
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    if (path === '/api/auth/login') {
      return Response.json({ ...issued, user: { ...admin, must_change_password: true } })
    }
    if (path === '/api/auth/me') return Response.json({}, { status: 401 })
    assert.equal(path, '/api/auth/change-password')
    assert.equal(init.headers.get('Authorization'), 'Bearer ' + issued.access_token)
    assert.equal(init.method, 'POST')
    assert.deepEqual(JSON.parse(init.body), { current_password: 'sample-input', new_password: 'changed-input' })
    return new Response(null, { status: 204 })
  })
  const session = await login(admin.username, 'sample-input', signal)
  assert.equal(session.changeRequired, true)
  await changePassword(session.token, 'sample-input', 'changed-input', signal)
  await assert.rejects(verify(session, signal), e => e.endSession && e.message.includes('만료'))
})

test('변경 조건은 글자 수와 UTF-8 바이트 수, 기존 값과 확인 입력을 비교한다', () => {
  for (const input of ['일곱글자미만', '가'.repeat(25), ' '.repeat(9), 'sample-input']) {
    assert.ok(passwordError('sample-input', input, input))
  }
  assert.ok(passwordError('sample-input', 'changed-input', 'other-input'))
  assert.equal(passwordError('sample-input', '가'.repeat(24), '가'.repeat(24)), undefined)
})

test('권한, 사용자 일치, 응답 형식과 만료를 확인하며 서버 오류의 원문을 숨긴다', async t => {
  let response
  t.mock.method(globalThis, 'fetch', async path => path.endsWith('/login') ? Response.json(issued) : response)
  for (const user of [{ ...admin, role: 'user' }, { ...admin, id: admin.id + 1 },
    { ...admin, must_change_password: 'false' }, null]) {
    response = Response.json(user)
    await assert.rejects(login('sample', 'sample-input', signal), e => e.endSession)
  }
  for (const status of [401, 403, 503]) {
    response = Response.json({ detail: 'sample-input' }, { status })
    await assert.rejects(login('sample', 'sample-input', signal), e => e.endSession && !e.message.includes('sample-input'))
  }
  response = Response.json({ ...admin, must_change_password: true })
  assert.equal((await login('sample', 'sample-input', signal)).changeRequired, true)
})
