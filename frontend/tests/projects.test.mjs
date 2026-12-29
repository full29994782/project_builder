import assert from 'node:assert/strict'
import test from 'node:test'
import { initialSettings, newSession, screenError } from '../src/editor.ts'
import { adminSetup, check, defaults, destination, generationFor, getJob, projectScreens, suggest } from '../src/projects.ts'

const secret = 'dummy+value@123'
const project = { ...defaults, db_password: secret, screen: initialSettings }

test('기본 관리자 로그인과 생성 옵션별 준비 안내에 접속 정보가 섞이지 않는다', () => {
  assert.ok(defaults.include_frontend && defaults.include_user && defaults.include_admin)
  assert.match(adminSetup(project), /첫 로그인/)
  assert.match(adminSetup({ ...project, include_backend: false }), /VITE_API_PROXY_TARGET/)
  assert.match(adminSetup({ ...project, create_db: false }), /새 PostgreSQL/)
  assert.match(adminSetup({ ...project, run_migrations: false }), /alembic upgrade head/)
  assert.match(adminSetup({ ...project, create_env: false }), /DATABASE_URL/)
  assert.equal(adminSetup({ ...project, include_admin: false }), '')
  assert.equal(adminSetup({ ...project, include_frontend: false }), '')
  assert.ok(!adminSetup(project).includes(secret))
})

test('같은 탭에서 작업을 이어갈 때 제출한 설정과 작업 ID만 유지하고 비밀번호는 제외한다', () => {
  const job = { id: 'job-1', status: 'pending', steps: [], message: '생성 대기 중' }
  const saved = generationFor(job, project)
  assert.equal(saved.job.id, job.id)
  assert.equal(saved.passwordRequired, true)
  assert.equal('db_password' in saved.project, false)
  assert.equal(JSON.stringify(saved).includes(secret), false)
  assert.deepEqual({ ...saved.project, db_password: secret }, project)
  assert.equal(generationFor(job, { ...project, db_password: '' }).passwordRequired, false)
})

test('화면 설정은 글자 수와 불리언 형식을 검사하고 원문을 유지한다', () => {
  const screen = { ...initialSettings, title: '😀'.repeat(24), greeting: '가'.repeat(50) }
  assert.equal(screenError(screen), undefined)
  for (const name of ['title', 'greeting']) {
    const text = screen[name] + 'a'
    const invalid = { ...screen, [name]: text }
    assert.ok(screenError(invalid))
    assert.equal(invalid[name], text)
  }
  for (const name of ['showGreeting', 'showEmpty', 'showProfile', 'collapsed']) {
    assert.ok(screenError({ ...screen, [name]: 'false' }))
  }
})

test('한글 폴더명, 숫자로 시작하는 이름과 예약어를 처리한다', () => {
  assert.deepEqual(suggest(' 한글 홈 '), { folder_name: '한글_홈', db_name: 'my_project' })
  assert.deepEqual(suggest('9 Test'), { folder_name: '9_Test', db_name: 'project_9_test' })
  assert.equal(suggest('CON').folder_name, 'my_project')
  assert.equal(destination({ parent_dir: 'C:\\work\\', folder_name: '앱' }), 'C:\\work\\앱')
})

test('경로 검사에서는 비밀번호가 비어 있고 DB 중복은 HTTP 200이어도 실패한다', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const data = JSON.parse(init.body)
    if (url === '/api/projects/validate') {
      assert.equal(data.db_password, '')
      return Response.json({ ok: true, message: '사용 가능' })
    }
    assert.equal(url, '/api/database/check')
    assert.equal(data.db_password, secret)
    return Response.json({ ok: false, message: '이미 존재하는 DB입니다.' })
  })
  assert.equal((await check('projects/validate', project)).ok, true)
  await assert.rejects(check('database/check', project), /이미 존재/)
})

test('진행 조회의 HTTP 오류, 실패 단계와 DB 접속 문자열에서 비밀번호를 숨긴다', async t => {
  let interrupted = true
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    assert.equal(init.method, 'GET')
    assert.equal(init.body, undefined)
    if (interrupted) return Response.json({ message: '실패 ' + secret }, { status: 503 })
    return Response.json({
      id: 'sample', status: 'failed', message: '실패 ' + encodeURIComponent(secret),
      steps: [{ name: 'DB 생성', status: 'failed', message: 'postgresql://user:' + secret + '@localhost' }],
    })
  })
  const poll = () => getJob('projects/sample/progress', { secret })
  await assert.rejects(poll(), error => !error.message.includes(secret))
  interrupted = false
  const job = await poll()
  assert.equal(job.status, 'failed')
  assert.ok(!job.message.includes(encodeURIComponent(secret)))
  assert.ok(!job.steps[0].message.includes(secret))
})

test('생성 요청은 이전 6필드를 유지하고 선택하지 않은 역할의 문구를 제외한다', () => {
  const screens = { user: newSession().screen, admin: newSession().screen }
  screens.user.greeting = '사용자 문구'
  screens.admin.greeting = '관리자 문구'
  assert.deepEqual(projectScreens(defaults, screens).screens, screens)
  for (const role of ['user', 'admin']) {
    const selected = projectScreens({ ...defaults, include_user: role === 'user', include_admin: role === 'admin' }, screens)
    assert.deepEqual(Object.keys(selected.screen), Object.keys(initialSettings))
    assert.equal(selected.screen.greeting, screens[role].greeting)
    assert.deepEqual(selected.screens[role], screens[role])
    assert.ok(!JSON.stringify(selected).includes(screens[role === 'user' ? 'admin' : 'user'].greeting))
  }
  assert.deepEqual(projectScreens({ ...defaults, include_frontend: false }, screens), { screen: initialSettings })
})
