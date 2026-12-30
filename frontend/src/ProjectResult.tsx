import { Fragment } from 'react'
import { currentPage, pageName } from './editor'
import { CircleCheck, CircleX, FolderOpen } from 'lucide-react'
import { adminSetup, destination, states, type Job, type Project } from './projects'
import type { Block } from './PageContent'

function hasWorkbook(blocks: Block[]): boolean {
  return blocks.some(block => block.type === 'xlsx' || hasWorkbook(block.children ?? []))
}

export function Review({ project: p }: { project: Project }) {
  const screens = Object.values(p.screens ?? {})
  const usesDb = screens.some(screen => screen.entities?.length
    || screen.pages.some(page => page.kind === 'manage' && page.entity === 'notices'))
  const roles = [p.include_user && '사용자 /', p.include_admin && '로그인 /login · 관리자 /admin'].filter(Boolean)
  const options = [
    p.create_env && '로컬 .env', p.install_dependencies && '의존성 설치', p.init_git && 'Git 초기화',
  ].filter(Boolean)
  return (
    <>
      <h3>생성할 프로젝트를 확인하세요</h3>
      <dl className="review">
        <dt>프로젝트명</dt><dd>{p.project_name}</dd>
        {p.description && <><dt>설명</dt><dd>{p.description}</dd></>}
        <dt>최종 경로</dt><dd>{destination(p)}</dd>
        {p.include_frontend && (
          <>
            <dt>프론트엔드</dt><dd>{roles.join(' · ')} (포트 {p.frontend_port})</dd>
            {p.include_admin && <><dt>관리자 인증</dt><dd>{adminSetup(p)}</dd></>}
            {p.screens && Object.entries(p.screens).filter(([role]) => role === 'user' ? p.include_user : p.include_admin).map(([role, screen]) => (
              <Fragment key={role}>
                <dt>{role === 'user' ? '사용자' : '관리자'} 화면</dt>
                <dd>
                  {screen.pages.length}페이지 · 시작 화면 {pageName(currentPage(screen))}<br />
                  메뉴 {screen.collapsed ? '접힘' : '펼침'}<br />
                  {screen.pages.map(page => page.menuLabel.trim() || pageName(page)).join(' · ')}<br />
                  {screen.pages.map(page => page.path && <div key={page.id}>
                    {page.path} · {page.kind !== 'manage' ? pageName(page)
                      : page.entity === 'notices' ? '공지 API와 DB 사용'
                      : screen.entities?.some(item => item.name === page.entity) ? 'API와 DB 사용' : '샘플 데이터'}
                  </div>)}
                  {screen.showGreeting ? '인사말 “' + screen.greeting + '”' : '인사말 숨김'} · 프로필 {screen.showProfile ? '표시' : '숨김'} · 빈 화면 안내 {screen.showEmpty ? '표시' : '숨김'}
                </dd>
              </Fragment>
            ))}
          </>
        )}
        {p.include_backend && <><dt>백엔드</dt><dd>FastAPI (포트 {p.backend_port})</dd></>}
        <dt>데이터베이스</dt><dd>{p.create_db
          ? <>{p.db_name} 생성 ({p.db_host}:{p.db_port} · {p.db_user})<br />Alembic {p.run_migrations ? '적용' : '생략'}</>
          : 'DB 연결, 생성, 마이그레이션 생략'}</dd>
        <dt>기본 파일</dt><dd>문서 7개 · .env.example</dd>
        <dt>추가 옵션</dt><dd>{options.join(' · ') || '없음'}</dd>
      </dl>
      <p className="hint">샘플 데이터와 입력값, 파일, AI 대화 기록과 초안은 생성물에 포함되지 않습니다.</p>
      {usesDb && (!p.include_backend || !p.run_migrations)
        && <p className="hint">실제 조회와 저장에는 API 연결, DB 설정과 마이그레이션이 필요합니다.</p>}
      {!p.include_backend && screens.some(s => s.pages.some(page => hasWorkbook(page.blocks)))
        && <p className="hint">엑셀 미리보기를 사용하려면 미리보기 API가 있는 서버를 연결하세요.</p>}
      {p.create_env && p.db_password && <p className="hint">새 프로젝트의 backend/.env에 비밀번호가 포함됩니다. 이 파일을 공유하지 마세요.</p>}
    </>
  )
}

function StartGuide({ project: p }: { project: Project }) {
  const url = 'http://127.0.0.1:' + p.frontend_port
  return (
    <>
      <div className="project-path"><FolderOpen /><div>생성 위치<strong>{destination(p)}</strong></div></div>
      <h3>실행 방법</h3>
      <p className="hint">새 프로젝트 폴더에서 구성별로 PowerShell 창을 열어 실행하세요.</p>
      {p.include_frontend && (
        <>
          <pre>{['cd frontend', !p.install_dependencies && 'pnpm.cmd install --frozen-lockfile', 'pnpm.cmd dev'].filter(Boolean).join('\n')}</pre>
          <div className="db-actions">
            {p.include_user && <a href={url + '/'} target="_blank" rel="noreferrer">사용자 {url}/</a>}
            {p.include_admin && <a href={url + '/login'} target="_blank" rel="noreferrer">로그인 {url}/login</a>}
            {p.include_admin && <a href={url + '/admin'} target="_blank" rel="noreferrer">관리자 {url}/admin</a>}
          </div>
        </>
      )}
      {p.include_backend && (
        <pre>{[
          'cd backend', !p.install_dependencies && 'py -3.12 -m venv .venv',
          !p.install_dependencies && '.\\.venv\\Scripts\\python.exe -m pip install -r requirements.txt',
          '.\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port ' + p.backend_port + ' --reload',
        ].filter(Boolean).join('\n')}</pre>
      )}
      {p.include_frontend && p.include_admin && (
        <>
          <h3>관리자 첫 로그인</h3>
          {(!p.include_backend || !p.create_db || !p.run_migrations || !p.create_env)
            && <p className="hint">{adminSetup(p)}</p>}
          <p className="hint">
            {p.include_backend
              ? '신규 로컬 DB에 마이그레이션을 적용한 뒤 /login에서 아이디 admin과 새 프로젝트 README.md의 초기 비밀번호를 입력하세요.'
              : '연결한 서버의 관리자 계정으로 /login에서 로그인하세요.'}
            {' '}비밀번호 변경을 마치고 새 비밀번호로 로그인하면 /admin이 열립니다. 새로고침하면 다시 로그인해야 합니다.
          </p>
        </>
      )}
    </>
  )
}

export function Result({ job, project, passwordRequired, changePassword }: {
  job: Job, project: Project, passwordRequired: boolean, changePassword: (password: string) => void
}) {
  const done = job.steps.filter(({ status }) => status === 'succeeded' || status === 'skipped').length
  const failed = job.status === 'failed'
  const success = job.status === 'succeeded'
  return (
    <>
      <h3 role="status">
        {success ? <CircleCheck /> : failed ? <CircleX /> : null}
        {project.project_name} · 생성 {states[job.status]} ({done}/{job.steps.length})
      </h3>
      <progress aria-label="처리한 단계" max={job.steps.length || 1} value={done} />
      <p className={failed ? 'project-error' : 'hint'} role={failed ? 'alert' : 'status'}>{job.message}</p>
      {success && <StartGuide project={project} />}
      {failed && (
        <>
          <p className="hint">원인을 해결한 뒤 같은 설정으로 실패한 단계부터 재시도하세요. 이미 생성된 폴더와 파일은 유지됩니다.</p>
          {project.create_db && (
            <>
              <label>DB 비밀번호
                <input type="password" autoComplete="new-password" value={project.db_password}
                  required={passwordRequired} aria-describedby={passwordRequired ? 'retry-password' : undefined}
                  onChange={e => changePassword(e.target.value)} />
              </label>
              {passwordRequired && <p className="hint" id="retry-password">창을 닫으면 비밀번호가 지워집니다. 재시도하려면 기존 비밀번호를 입력하세요.</p>}
            </>
          )}
        </>
      )}
      <ol className="project-steps">
        {job.steps.map(({ name, status, message }, i) => (
          <li key={i} data-state={status}>
            <span>{i + 1}. {name}</span><strong>{states[status]}</strong>
            {message && message !== name + ' 완료' && <small>{message}</small>}
          </li>
        ))}
      </ol>
    </>
  )
}
