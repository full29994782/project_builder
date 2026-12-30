import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronRight, FolderPlus, X } from 'lucide-react'
import { initialSettings, screenError, type Screens } from './editor.ts'
import { validScreen } from './ai'
import { Basics, Configuration } from './ProjectOptions'
import { Result, Review } from './ProjectResult'
import { check, defaults, generationFor, getJob, projectScreens, request, suggest, type Generation, type Options } from './projects'
import './project.css'

const stages = ['기본 정보', '구성 및 설치', '최종 확인', '생성 결과']

function combinationError(o: Options) {
  if (!o.include_backend && !o.include_frontend) return '프론트엔드와 백엔드 중 하나 이상을 선택하세요.'
  if (o.include_frontend && !o.include_user && !o.include_admin) return '사용자와 관리자 중 하나 이상의 화면을 선택하세요.'
  if (o.include_frontend && o.include_backend && o.frontend_port === o.backend_port) return '두 서버의 포트를 다르게 지정하세요.'
}

export type RoleOptions = Pick<Options, 'include_frontend' | 'include_user' | 'include_admin'>

export default function ProjectDialog({ screens, roles, resume, onClose }: {
  screens: Screens
  roles: RoleOptions
  resume: Generation | null
  onClose: (generation: Generation | null, roles: RoleOptions) => void
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const manual = useRef({ folder_name: false, db_name: false })
  const [options, setOptions] = useState({ ...defaults, ...roles })
  const [setupStage, setStage] = useState(0)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [tested, setTested] = useState('')
  const [checked, setChecked] = useState('')
  const [generation, setGeneration] = useState(resume)
  const stage = generation ? 3 : setupStage
  const job = generation?.job
  const running = job?.status === 'pending' || job?.status === 'running'
  const project = generation
    ? { ...generation.project, db_password: options.db_password }
    : { ...options, ...projectScreens(options, screens), project_name: options.project_name.trim(), parent_dir: options.parent_dir.trim() }
  const missingPassword = generation?.passwordRequired && !project.db_password
  const close = () => {
    // Only remember the role switches. Credentials and prior job settings stay in this dialog.
    const { include_frontend, include_user, include_admin } = options
    onClose(generation, { include_frontend, include_user, include_admin })
  }

  useLayoutEffect(() => {
    const dialog = modal.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  useLayoutEffect(() => {
    body.current?.scrollTo(0, 0)
    const first = body.current?.querySelector<HTMLElement>('input:enabled') ?? body.current
    first?.focus()
  }, [stage])

  useEffect(() => {
    if (!generation || !running || error) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const status = await getJob('projects/' + encodeURIComponent(generation.job.id) + '/progress', {
          secret: options.db_password, signal: controller.signal,
        })
        if (!controller.signal.aborted) setGeneration({ ...generation, job: status })
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message)
      }
    }, 900)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [generation, running, error, options.db_password])

  function update(patch: Partial<Options>) {
    const next = { ...options, ...patch }
    if ('folder_name' in patch) manual.current.folder_name = true
    if ('db_name' in patch) manual.current.db_name = true
    if ('project_name' in patch) {
      const names = next.project_name.trim() ? suggest(next.project_name) : defaults
      if (!manual.current.folder_name) next.folder_name = names.folder_name
      if (!manual.current.db_name) next.db_name = names.db_name
    }
    if ('include_frontend' in patch) {
      next.include_user = next.include_admin = next.include_frontend
      if (!next.include_frontend) next.frontend_port = defaults.frontend_port
    }
    if ('include_backend' in patch) {
      next.create_db = next.run_migrations = next.include_backend
      if (!next.include_backend) next.backend_port = defaults.backend_port
    }
    if (!next.create_db) {
      next.run_migrations = false
      next.db_password = ''
      next.db_host = defaults.db_host
      next.db_port = defaults.db_port
      next.db_user = defaults.db_user
    }
    if (Object.keys(patch).some(key => key.startsWith('db_')) || !next.create_db || next.db_name !== options.db_name) {
      setTested('')
      setChecked('')
    }
    setOptions(next)
    setError('')
    setNote('')
  }

  async function perform(label: string, action: () => Promise<void>) {
    if (busy) return
    setError('')
    setBusy(label)
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  function pick() {
    void perform('폴더 선택 중', async () => {
      const { path } = await request<{ path: string }>('projects/pick-folder', { secret: project.db_password })
      if (path) update({ parent_dir: path })
    })
  }

  function verify(action: 'test' | 'check') {
    const record = action === 'test' ? setTested : setChecked
    record('')
    void perform(action === 'test' ? '연결 확인 중' : 'DB명 확인 중', async () => {
      const result = await check('database/' + action, project)
      record(result.message || '확인했습니다.')
    })
  }

  function validate() {
    const issue = stage === 1 && (combinationError(options) || screenError(project.screen)
      || (project.screens && (!validScreen(project.screens.user, 'user') || !validScreen(project.screens.admin, 'admin'))
        && '역할별 페이지와 메뉴 설정을 확인하세요.'))
    if (issue) return setError(issue)
    void perform('설정 확인 중', async () => {
      // 이전 단계로 돌아간 경우 뒤쪽의 미완성 입력이 경로 확인을 가로막지 않게 한다.
      const { project_name, description, parent_dir, folder_name, db_name } = project
      const basic = {
        ...defaults, project_name, description, parent_dir, folder_name, db_name, screen: initialSettings,
        create_db: options.create_db, run_migrations: options.run_migrations,
      }
      const result = await check('projects/validate', stage === 0 ? basic : project)
      if (stage === 0) {
        setOptions({
          ...options,
          folder_name: manual.current.folder_name ? options.folder_name : result.suggested_folder_name || options.folder_name,
          db_name: manual.current.db_name ? options.db_name : result.suggested_db_name || options.db_name,
        })
      } else if (project.create_db && !checked) {
        const db = await check('database/check', project)
        setChecked(db.message || '사용 가능한 DB명입니다.')
      }
      setNote(result.message)
      setStage(stage + 1)
    })
  }

  function generate() {
    if (job && (job.status !== 'failed' || missingPassword)) return
    void perform('생성 요청 중', async () => {
      const path = job ? 'projects/' + encodeURIComponent(job.id) + '/retry' : 'projects/generate'
      const accepted = await getJob(path, { secret: project.db_password, data: project })
      setGeneration(generationFor(accepted, project))
      setNote('')
      body.current?.scrollTo(0, 0)
    })
  }

  function startNew() {
    setGeneration(null)
    setStage(0)
    setOptions({ ...defaults, ...roles })
    manual.current = { folder_name: false, db_name: false }
    setTested('')
    setChecked('')
    setError('')
    setNote('')
  }

  return (
    <dialog ref={modal} className="project-dialog" aria-labelledby="project-title"
      onCancel={event => { event.preventDefault(); if (!busy) close() }}>
      <header>
        <h2 id="project-title"><FolderPlus />프로젝트 생성</h2>
        <button aria-label="생성 창 닫기" disabled={!!busy} onClick={close}><X /></button>
      </header>
      <ol className="stage-list">
        {stages.map((name, index) => (
          <li key={name} aria-current={index === stage ? 'step' : undefined}>
            <b>{index < stage ? <Check /> : index + 1}</b>{name}
          </li>
        ))}
      </ol>
      <form autoComplete="off" onSubmit={event => {
        event.preventDefault()
        if (stage < 2) validate()
      }}>
        <div className="project-content" ref={body} tabIndex={-1}>
          <fieldset disabled={!!busy}>
            {stage === 0 && <Basics options={options} update={update} pick={pick} />}
            {stage === 1 && <Configuration options={options} update={update} verify={verify} tested={tested} checked={checked} />}
            {stage === 2 && <Review project={project} />}
            {generation && <Result job={generation.job} project={project} passwordRequired={generation.passwordRequired}
              changePassword={db_password => update({ db_password })} />}
          </fieldset>
        </div>
        <footer>
          {error ? <p role="alert" className="project-error">{error}</p>
            : <p role="status">{busy || note || (running && '창을 닫아도 작업은 계속됩니다. 이 탭에서 프로젝트 생성을 다시 열어 확인하세요.')}</p>}
          {stage < 3 && (
            <button className="outline" type="button" disabled={!!busy}
              onClick={() => {
                if (stage === 0) return close()
                setStage(stage - 1)
                setNote('')
                setError('')
              }}>{stage === 0 ? '취소' : '이전'}</button>
          )}
          {stage < 2 && <button className="primary" type="submit" disabled={!!busy}>다음<ChevronRight /></button>}
          {stage === 2 && <button className="primary" type="button" disabled={!!busy} onClick={generate}>생성 시작</button>}
          {job && !running && (
            <button className="outline" type="button" disabled={!!busy} onClick={startNew}>새 프로젝트 생성</button>
          )}
          {job?.status === 'failed' && (
            <button className="primary" type="button" disabled={!!busy || missingPassword} onClick={generate}>재시도</button>
          )}
          {running && error && <button className="primary" type="button" onClick={() => setError('')}>진행 다시 확인</button>}
          {job && !running && <button className={job.status === 'failed' ? 'outline' : 'primary'} type="button" disabled={!!busy} onClick={close}>닫기</button>}
        </footer>
      </form>
    </dialog>
  )
}
