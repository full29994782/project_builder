import { Database, FolderOpen, Layers, Settings2 } from 'lucide-react'
import { adminSetup, destination, type Options } from './projects'

type Fields = { options: Options, update: (patch: Partial<Options>) => void }

function Port({ label, value, onChange }: {
  label: string, value: number, onChange: (port: number) => void
}) {
  return (
    <label>{label}
      <input type="number" inputMode="numeric" min={1} max={65535} required
        value={value || ''} onChange={e => onChange(Number(e.target.value))} />
    </label>
  )
}

export function Basics({ options: o, update, pick }: Fields & { pick: () => void }) {
  return (
    <>
      <div className="project-fields">
        <label className="wide">프로젝트명
          <input name="project_name" required pattern=".*\S.*" value={o.project_name} maxLength={100}
            placeholder="예) Team Portal" onChange={e => update({ project_name: e.target.value })} />
        </label>
        <label className="wide">설명 (선택)
          <textarea rows={2} maxLength={2000} value={o.description}
            placeholder="프로젝트의 목적을 간단히 적어 주세요." onChange={e => update({ description: e.target.value })} />
        </label>
        <div className="wide">
          <label htmlFor="parent-dir">부모 폴더</label>
          <div className="folder-picker">
            <input id="parent-dir" required pattern=".*\S.*" placeholder="C:\projects" maxLength={4096}
              value={o.parent_dir} onChange={e => update({ parent_dir: e.target.value })} />
            <button type="button" className="outline" onClick={pick}><FolderOpen />찾기</button>
          </div>
        </div>
        <label>폴더명
          <input required maxLength={80} value={o.folder_name} placeholder="자동 추천"
            onChange={e => update({ folder_name: e.target.value })} />
        </label>
        <label>DB명
          <input required maxLength={63} value={o.db_name} placeholder="자동 추천"
            onChange={e => update({ db_name: e.target.value })} />
        </label>
      </div>
      <p className="hint">두 이름은 프로젝트명에서 추천합니다. 직접 수정한 이름은 유지됩니다.</p>
      <div className="project-path"><FolderOpen /><div>최종 경로<strong>{destination(o)}</strong></div></div>
    </>
  )
}

export function Configuration({ options: o, update, verify, tested, checked }: Fields & {
  verify: (action: 'test' | 'check') => void
  tested: string
  checked: string
}) {
  const db = o.include_backend && o.create_db
  return (
    <>
      <h3><Layers />프로젝트 구성</h3>
      <div className="project-fields">
        <label className="choice"><input type="checkbox" checked={o.include_frontend}
          onChange={e => update({ include_frontend: e.target.checked })} />프론트엔드</label>
        <label className="choice"><input type="checkbox" checked={o.include_backend}
          onChange={e => update({ include_backend: e.target.checked })} />백엔드</label>
        {o.include_frontend && (
          <div className="choice-row wide">
            <label className="choice"><input type="checkbox" checked={o.include_user}
              onChange={e => update({ include_user: e.target.checked })} />사용자 /</label>
            <label className="choice"><input type="checkbox" checked={o.include_admin}
              onChange={e => update({ include_admin: e.target.checked })} />관리자 /admin · 로그인 /login</label>
            {o.include_admin && <p className="hint">{adminSetup(o)}</p>}
          </div>
        )}
        {o.include_frontend && <Port label="프론트엔드 포트" value={o.frontend_port} onChange={frontend_port => update({ frontend_port })} />}
        {o.include_backend && <Port label="백엔드 포트" value={o.backend_port} onChange={backend_port => update({ backend_port })} />}
      </div>
      {o.include_backend && (
        <>
          <h3><Database />PostgreSQL</h3>
          <div className="project-fields">
            <label className="choice"><input type="checkbox" checked={o.create_db}
              onChange={e => update({ create_db: e.target.checked })} />DB 생성</label>
            <label className="choice"><input type="checkbox" checked={o.run_migrations} disabled={!db}
              onChange={e => update({ run_migrations: e.target.checked })} />Alembic 마이그레이션</label>
            {db && (
              <>
                <label>DB 호스트<input required value={o.db_host} onChange={e => update({ db_host: e.target.value })} /></label>
                <Port label="DB 포트" value={o.db_port} onChange={db_port => update({ db_port })} />
                <label>DB명<input required maxLength={63} value={o.db_name} onChange={e => update({ db_name: e.target.value })} /></label>
                <label>DB 사용자<input required value={o.db_user} onChange={e => update({ db_user: e.target.value })} /></label>
                <label className="wide">DB 비밀번호
                  <input type="password" autoComplete="new-password" value={o.db_password}
                    onChange={e => update({ db_password: e.target.value })} />
                </label>
                <div className="db-actions wide">
                  <button type="button" className="outline" onClick={() => verify('test')}>연결 테스트</button>
                  <button type="button" className="outline" onClick={() => verify('check')}>DB 중복 확인</button>
                </div>
                <div className="wide" role="status">
                  {tested && <p className="passed">{tested}</p>}
                  {checked && <p className="passed">{checked}</p>}
                  <p className="hint">비밀번호는 Builder에 저장하지 않습니다. 로컬 .env를 선택하면 새 프로젝트의 backend/.env에 접속 정보가 기록됩니다.</p>
                </div>
              </>
            )}
          </div>
        </>
      )}
      {!db && <p className="hint">DB 연결, 생성, 마이그레이션을 건너뜁니다.</p>}
      <h3><Settings2 />설치 옵션</h3>
      <div className="project-fields">
        <label className="choice"><input type="checkbox" checked={o.create_env}
          onChange={e => update({ create_env: e.target.checked })} />로컬 .env 생성</label>
        <label className="choice"><input type="checkbox" checked={o.install_dependencies}
          onChange={e => update({ install_dependencies: e.target.checked })} />의존성 설치</label>
        <label className="choice"><input type="checkbox" checked={o.init_git}
          onChange={e => update({ init_git: e.target.checked })} />Git 초기화</label>
      </div>
      <p className="hint">프로젝트 문서 7개와 선택한 구성의 .env.example은 항상 포함됩니다.</p>
    </>
  )
}
