import { screenError, type Role, type Screen, type Settings, type Turn } from './editor.ts'

export const labels = {
  title: '페이지 이름',
  greeting: '인사말 문구',
  showGreeting: '인사말 표시',
  showEmpty: '빈 화면 안내',
  showProfile: '프로필 표시',
  collapsed: '사이드바',
} satisfies Record<keyof Settings, string>

export type Field = keyof Settings
export const fields = Object.keys(labels) as Field[]
export type Proposal = { status: 'ok' | 'partial' | 'unsupported', changes: Partial<Settings> }

export function describe(field: Field, value: Settings[Field]) {
  if (typeof value === 'string') return value.trim() || (field === 'title' ? '홈 (기본값)' : '빈 문구')
  if (field === 'collapsed') return value ? '접힘' : '펼침'
  return value ? '표시' : '숨김'
}

// Legacy /screen helpers are kept for compatibility. The editor sends only /chat.
export function suggestFields(text: string) {
  const greeting = /인사|환영|greeting|welcome/i.test(text)
  const visibility = /표시|보이|보여|숨|감추|끄|꺼|켜|없애|hide|show/i.test(text)
  const matches = {
    title: /제목|타이틀|(?:페이지|홈|화면)\s*(?:이름|명)|title|page name/i.test(text),
    greeting: greeting && (!visibility || /문구|내용|변경|바꿔|수정|["'‘“]/.test(text)),
    showGreeting: greeting && visibility,
    showEmpty: /빈\s*(?:화면|상태)|콘텐츠|안내|empty/i.test(text),
    showProfile: /프로필|프로파일|아바타|profile/i.test(text),
    collapsed: /사이드\s*바|메뉴.*(?:접|펼)|sidebar|collapse/i.test(text),
  }
  return fields.filter(field => matches[field])
}

export function selectFields(settings: Settings, selected: Field[]): Partial<Settings> {
  return Object.fromEntries(fields.filter(field => selected.includes(field)).map(field => [field, settings[field]]))
}

const errors: Record<string, string> = {
  too_large: '화면과 직전 대화를 포함한 요청 본문이 서버의 8 MiB 한도를 넘었습니다.',
  invalid_request: '요청 내용, 역할, 화면과 이전 대화 형식을 확인하세요.',
  no_key: '서버에 OpenAI API 키가 설정되지 않았습니다. 속성은 직접 편집할 수 있습니다.',
  config: '서버의 OpenAI 설정을 확인하세요.',
  sensitive: '요청, 직전 대화와 현재 화면에서 키, 접속 정보, 경로 또는 특수 제어 문자를 제거하세요.',
  busy: '다른 AI 요청을 처리하고 있습니다. 잠시 후 다시 시도하세요.',
  auth: 'OpenAI 인증에 실패했습니다. 서버의 키와 모델 접근 권한을 확인하세요.',
  limit: 'OpenAI 요청 또는 사용 한도에 도달했습니다. 사용량을 확인한 뒤 다시 시도하세요.',
  timeout: '응답 시간이 초과되었습니다. 화면을 변경하지 않았습니다.',
  refused: 'AI가 요청을 거절했습니다. 변경할 항목을 다르게 설명해 보세요.',
  incomplete: 'AI 응답이 끝까지 도착하지 않았습니다. 요청을 짧게 나누어 보세요.',
  invalid: '응답의 형식이나 편집 범위가 올바르지 않습니다. 화면을 변경하지 않았습니다.',
  unsupported: '요청 전체를 처리할 수 없습니다. 홈 설정, 페이지와 메뉴, 문구·목록·표·내부 이동 버튼만 지원합니다.',
  context_length_exceeded: '모델이 처리할 수 있는 입력 한도를 넘었습니다. 현재 화면과 요청 크기를 확인하세요.',
  provider: 'OpenAI 요청에 실패했습니다. 서버의 모델 설정과 연결 상태를 확인하세요.',
  models_invalid: '모델 목록을 읽지 못했습니다. AI 설정에서 다시 조회하세요.',
  model_unsupported: '서버 기본 모델을 지원하지 않습니다. AI 설정에서 다른 모델을 선택하거나 서버 설정을 확인하세요.',
  model_unavailable: '현재 모델을 사용할 수 없습니다. AI 설정에서 목록을 다시 조회하고 모델을 선택하세요.',
}

const modelKey = 'project-builder.ai.model'

function isModelId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 128
    && /^gpt-(?:4o|\d(?:\.\d+)?)(?:-(?:mini|nano|astra|sol|luna))?$/.test(value)
}

// null follows the server. A corrupted preference cannot silently switch models.
export function readModel(): string | null {
  try {
    const stored = localStorage.getItem(modelKey)
    return stored === null || isModelId(stored) ? stored : ''
  } catch {
    return null
  }
}

export function saveModel(model: string | null) {
  if (model === null) localStorage.removeItem(modelKey)
  else if (isModelId(model)) localStorage.setItem(modelKey, model)
  else throw new Error(errors.model_unavailable)
}

function errorMessage(code: unknown) {
  return typeof code === 'string' && Object.hasOwn(errors, code) ? errors[code] : undefined
}

type Usage = { input_tokens: number, output_tokens: number, total_tokens: number }
type TokenLimit = { remaining_tokens: number, limit_tokens: number, reset_at_ms: number }
export type TokenReport = { latest: Usage | null, model: string | null, limit: TokenLimit | null }
export type TokenSummary = TokenReport & { total: Usage | null }

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function usageOf(value: unknown): Usage | null {
  if (!value || typeof value !== 'object') return null
  const { input_tokens, output_tokens, total_tokens } = value as Partial<Usage>
  if (!count(input_tokens) || !count(output_tokens) || !count(total_tokens)
    || input_tokens + output_tokens !== total_tokens) return null
  return { input_tokens, output_tokens, total_tokens }
}

function limitOf(value: unknown): TokenLimit | null {
  if (!value || typeof value !== 'object') return null
  const { remaining_tokens, limit_tokens, reset_at_ms } = value as Partial<TokenLimit>
  const now = Date.now()
  if (!count(remaining_tokens) || !count(limit_tokens) || !count(reset_at_ms)
    || !limit_tokens || remaining_tokens > limit_tokens
    || reset_at_ms <= now || reset_at_ms - now > 2147483647) return null
  return { remaining_tokens, limit_tokens, reset_at_ms }
}

export function addReport(previous: TokenSummary, report: TokenReport): TokenSummary {
  const { latest } = report
  const { total } = previous
  if (!latest || !total) return { ...report, total: total ?? latest }
  return { ...report, total: usageOf({
    input_tokens: total.input_tokens + latest.input_tokens,
    output_tokens: total.output_tokens + latest.output_tokens,
    total_tokens: total.total_tokens + latest.total_tokens,
  }) }
}

const tokenKey = 'project-builder.ai.tokens'

export function readTokens(): TokenSummary {
  const empty = { total: null, latest: null, model: null, limit: null }
  try {
    const stored = JSON.parse(sessionStorage.getItem(tokenKey) ?? 'null')
    const total = usageOf(stored?.total)
    const latest = usageOf(stored?.latest)
    if (!total || (latest && (latest.input_tokens > total.input_tokens || latest.output_tokens > total.output_tokens))) {
      return empty
    }
    return { ...empty, latest, total }
  } catch {
    return empty
  }
}

export function saveTokens({ latest, total }: TokenSummary) {
  try {
    if (total) sessionStorage.setItem(tokenKey, JSON.stringify({ latest: usageOf(latest) ?? undefined, total: usageOf(total) }))
    else sessionStorage.removeItem(tokenKey)
  } catch {
    // Tab memory still works when site storage is disabled.
  }
}

async function requestAI(path: string, signal: AbortSignal, body?: string) {
  const timeout = AbortSignal.timeout(path === '/api/ai/chat' ? 200000 : body ? 38000 : 12000)
  const response = await fetch(path, {
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body } : { method: 'GET' }),
    signal: AbortSignal.any([signal, timeout]), cache: 'no-store', redirect: 'error',
  }).catch(() => {
    throw new Error(timeout.aborted ? errors.timeout : '로컬 API에 연결할 수 없습니다. 서버 상태를 확인하세요.')
  })
  const result = await response.json().catch(() => null)
  if (timeout.aborted) throw new Error(errors.timeout)
  const error = response.ok ? null : errorMessage(result?.code) ?? (response.status === 422
    ? '요청 길이와 화면 설정, AI 설정의 모델을 확인하세요.' : '로컬 API에서 요청을 처리하지 못했습니다.')
  return { result, error }
}

export type ModelSettings = { defaultModel: string | null, models: string[] | null, error: string }

export async function requestModels(check: boolean, signal: AbortSignal): Promise<ModelSettings> {
  const { result, error } = await requestAI(check ? '/api/ai/models?check=true' : '/api/ai/models', signal)
  if (error) throw new Error(error)
  const { default_model: defaultModel, models, code } = result ?? {}
  if ((defaultModel !== null && !isModelId(defaultModel))
    || (models !== null && (!Array.isArray(models) || !models.every(isModelId)))
    || (code === null && check && models === null)) {
    throw new Error(errors.models_invalid)
  }
  return { defaultModel, models: code === null ? models : null,
    error: code === null ? '' : errorMessage(code) ?? errors.models_invalid }
}

export async function requestProposal(
  instruction: string, settings: Settings, selected: Field[], signal: AbortSignal, model: string | null = null,
  onReport?: (report: TokenReport) => void,
) {
  if (model !== null && !isModelId(model)) throw new Error(errors.model_unavailable)
  const screen = selectFields(settings, selected)
  const report: TokenReport = { latest: null, model: null, limit: null }
  try {
    const body = JSON.stringify({ instruction, screen, model: model ?? undefined })
    const { result, error } = await requestAI('/api/ai/screen', signal, body)
    report.latest = usageOf(result?.usage)
    if (isModelId(result?.model) && (model === null || result.model === model)) report.model = result.model
    if (error) throw new Error(error)
    const changes = result?.changes
    if (!['ok', 'partial', 'unsupported'].includes(result?.status) || !changes || typeof changes !== 'object'
      || Array.isArray(changes) || (result.status === 'unsupported' && Object.keys(changes).length)
      || Object.keys(changes).some(key => !Object.hasOwn(screen, key)
        || typeof changes[key] !== typeof screen[key as Field] || changes[key] === screen[key as Field])) {
      throw new Error(errors.invalid)
    }
    if (report.model) report.limit = limitOf(result.rate_limit)
    return { status: result.status, changes } as Proposal
  } finally {
    // Count once per response, independent of review, apply or undo.
    if (!signal.aborted) onReport?.(report)
  }
}

function exact(value: unknown, keys: string[]): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

function uniqueId(id: unknown, ids: Set<string>) {
  if (typeof id !== 'string' || !id.trim() || ids.has(id)) return false
  ids.add(id)
  return true
}

export function validScreen(value: unknown): value is Screen {
  if (!exact(value, [...fields, 'activePageId', 'pages'])) return false
  const screen = value as Screen
  if (screenError(screen) || !Array.isArray(screen.pages)) return false
  const pages = new Set<string>()
  for (const page of screen.pages) {
    if (!exact(page, ['id', 'title', 'menuLabel', 'blocks']) || !uniqueId(page.id, pages)
      || /^\s*(?:[a-zA-Z][\p{L}\p{N}_+.-]*:|[/\\]{2})/u.test(page.id)
      || typeof page.title !== 'string' || typeof page.menuLabel !== 'string' || !Array.isArray(page.blocks)
      || (page.id === 'home' && page.title !== screen.title)) return false
  }
  if (!pages.has('home') || !pages.has(screen.activePageId)) return false
  const blocks = new Set<string>()
  for (const page of screen.pages) {
    for (const block of page.blocks) {
      if (!exact(block, ['id', 'type', 'text', 'items', 'columns', 'rows', 'targetPageId'])
        || !uniqueId(block.id, blocks)) return false
      const { type, text, items, columns, rows, targetPageId } = block
      if (!['text', 'list', 'table', 'button'].includes(type) || typeof text !== 'string'
        || !strings(items) || !strings(columns) || !Array.isArray(rows)
        || (type !== 'list' && items.length) || (type !== 'table' && (columns.length || rows.length))
        || (type === 'table' && !columns.length)
        || rows.some(row => !strings(row) || row.length !== columns.length)
        || (targetPageId !== '' && (type !== 'button' || !pages.has(targetPageId)))) return false
    }
  }
  return true
}

export async function requestChat(
  role: Role, screen: Screen, request: string, previous: Turn | null, model: string | null,
  signal: AbortSignal, onReport: (report: TokenReport) => void,
): Promise<{ screen: Screen, summary: string }> {
  if (model !== null && !isModelId(model)) throw new Error(errors.model_unavailable)
  if (!validScreen(screen)) throw new Error('현재 페이지와 메뉴, 블록 설정을 확인하세요.')
  const body = JSON.stringify({
    role, screen, request, model: model ?? undefined,
    previous: previous && { request: previous.request, summary: previous.summary },
  })
  const report: TokenReport = { latest: null, model: null, limit: null }
  try {
    const { result, error } = await requestAI('/api/ai/chat', signal, body)
    signal.throwIfAborted()
    report.latest = usageOf(result?.usage)
    if (isModelId(result?.model) && (!model || result.model === model)) report.model = result.model
    if (error) throw new Error(error)
    if (result?.status === 'unsupported' || result?.status === 'partial') throw new Error(errors.unsupported)
    if (result?.code) throw new Error(errorMessage(result.code) ?? errors.invalid)
    if ((result?.status !== undefined && result.status !== 'ok') || (result?.role !== undefined && result.role !== role)
      || (result?.model != null && !report.model)
      || typeof result?.summary !== 'string' || !result.summary.trim() || !validScreen(result.screen)) {
      throw new Error(errors.invalid)
    }
    if (report.model) report.limit = limitOf(result.rate_limit)
    return { screen: result.screen, summary: result.summary }
  } finally {
    if (!signal.aborted) onReport(report)
  }
}
