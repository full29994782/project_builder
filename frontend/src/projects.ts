import type { Settings } from './editor'

export const defaults = {
  project_name: '', description: '', parent_dir: '', folder_name: '',
  db_host: 'localhost', db_port: 5432, db_name: '', db_user: 'postgres', db_password: '',
  create_db: true, run_migrations: true, create_env: true, install_dependencies: true,
  init_git: false, include_frontend: true, include_backend: true,
  include_user: true, include_admin: true, frontend_port: 5174, backend_port: 8001,
}

export type Options = typeof defaults
export type Project = Options & { screen: Settings }
export type Check = {
  ok: boolean
  message: string
  suggested_folder_name?: string
  suggested_db_name?: string
}
export const states = {
  pending: '대기', running: '진행 중', succeeded: '완료', failed: '실패', skipped: '건너뜀',
}
type State = keyof typeof states
export type Job = {
  id: string
  status: State
  message: string
  steps: { name: string, status: State, message: string }[]
}

export type Generation = {
  job: Job
  project: Omit<Project, 'db_password'>
  passwordRequired: boolean
}

// 재시도는 최초 요청과 같은 화면·옵션을 사용한다. 비밀번호는 열린 창에서만 다룬다.
export function generationFor(job: Job, { db_password, ...project }: Project): Generation {
  return { job, project, passwordRequired: !!db_password }
}

// 입력 중에는 로컬에서 미리 보여 주고, 다음 단계에서 서버의 추천값을 반영한다.
export function suggest(name: string) {
  const folder = name.replace(/[^a-zA-Z0-9가-힣_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, 80)
  const db = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'my_project'
  return {
    folder_name: folder && !/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(folder) ? folder : 'my_project',
    db_name: (/^\d/.test(db) ? 'project_' + db : db).slice(0, 63),
  }
}

export function destination({ parent_dir, folder_name }: Options) {
  const base = parent_dir.trim()
  const separator = base.includes('\\') ? '\\' : '/'
  return base && folder_name ? base.replace(/[\\/]+$/, '') + separator + folder_name : '부모 폴더와 폴더명을 입력하세요.'
}

function safeMessage(value: unknown, secret: string) {
  if (typeof value !== 'string' || !value) return ''
  if (/postgres(?:ql)?(?:\+\w+)?:\/\/|password|비밀번호\s*[:=]|DATABASE_URL|Traceback/i.test(value)) {
    return '접속 정보를 보호하기 위해 응답 내용을 숨겼습니다. 설정을 확인하세요.'
  }
  if (!secret) return value
  return value.replaceAll(encodeURIComponent(secret), '••••').replaceAll(secret, '••••')
}

type RequestOptions = { data?: Project, secret?: string, signal?: AbortSignal }

export async function request<T>(path: string, { data, secret = data?.db_password ?? '', signal }: RequestOptions = {}): Promise<T> {
  const timeout = AbortSignal.timeout(path.endsWith('pick-folder') ? 305000 : 30000)
  const response = await fetch('/api/' + path, {
    method: data || path.endsWith('pick-folder') ? 'POST' : 'GET',
    headers: data && { 'Content-Type': 'application/json' },
    body: data && JSON.stringify(data),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: 'no-store',
    redirect: 'error',
  }).catch(() => { throw new Error('로컬 API에 연결하지 못했습니다. 서버와 요청 상태를 확인하세요.') })
  const result = await response.json().catch(() => null)
  if (!result || typeof result !== 'object') throw new Error('로컬 API 응답을 확인할 수 없습니다.')
  if (!response.ok) throw new Error(safeMessage(result.message, secret)
    || '요청을 처리하지 못했습니다. 입력값과 로컬 API 상태를 확인하세요.')
  return result
}

export async function check(path: string, data: Project) {
  const result = await request<Check>(path, {
    data: path === 'projects/validate' ? { ...data, db_password: '' } : data,
    secret: data.db_password,
  })
  const message = safeMessage(result.message, data.db_password)
  if (result.ok !== true) throw new Error(message || '검사에 실패했습니다. 입력값을 확인하세요.')
  return { ...result, message }
}

export async function getJob(path: string, { secret, ...options }: RequestOptions & { secret: string }): Promise<Job> {
  const job = await request<Job>(path, { secret, ...options })
  if (typeof job.id !== 'string' || !job.id || !Object.hasOwn(states, job.status) || !Array.isArray(job.steps)
    || job.steps.some(step => !step || !Object.hasOwn(states, step.status))) {
    throw new Error('생성 상태를 확인할 수 없습니다.')
  }
  return {
    id: job.id, status: job.status, message: safeMessage(job.message, secret),
    steps: job.steps.map(step => ({
      name: safeMessage(step.name, secret), status: step.status, message: safeMessage(step.message, secret),
    })),
  }
}
