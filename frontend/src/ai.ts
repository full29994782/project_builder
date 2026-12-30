import { screenError, type Role, type Screen, type Screens, type Settings, type Turn, type Deferred, type Pending } from './editor.ts'
import type { Block } from './PageContent'
import type { RecordView, Entity, Field as InputField } from '../../skeleton/frontend/src/records'

export function chatExamples(role: Role, { pages, activePageId }: Screen) {
  const page = pages.find(item => item.id === activePageId)
  const area = page?.blocks.find(block => block.field?.type === 'textarea')
  if (area) {
    const edits = [
      ...(area.style?.height === 240 ? [] : ['높이를 240px로 바꿔줘']),
      ...(area.style?.background?.toUpperCase() === '#EAF2FF' ? [] : ['배경색을 #EAF2FF로 바꿔줘']),
      ...(role === 'admin' ? ['입력한 내용을 저장할 수 있게 해줘'] : []),
    ]
    if (edits.length) return edits
  }
  const hasNotices = pages.some(page => page.kind === 'manage' && page.entity === 'notices')
  if (role === 'admin') {
    const examples = [hasNotices
      ? '공지 관리에 제목 검색과 게시 상태 필터를 넣어줘'
      : '관리자 화면에서는 공지를 관리할 수 있어야해']
    if (!pages.some(page => page.kind === 'manage' && page.entity === 'partners')) {
      examples.push('거래처 관리 화면 만들어줘')
    }
    return examples
  }

  const examples = []
  if (!hasNotices) examples.push('게시된 공지사항 목록과 상세 화면을 만들어줘')
  examples.push('홈에 이용 안내 목록을 추가해줘')
  // A static notice page is also a valid button destination, but cannot provide admin filters.
  if (hasNotices || pages.some(page => page.id !== 'home' && !page.kind
    && (page.title.trim() === '공지사항' || page.menuLabel.trim() === '공지사항'))) {
    examples.push('공지사항으로 이동하는 버튼을 만들어줘')
  }
  return examples
}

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
  stale_confirmation: '이 확인 질문은 만료되었습니다. 현재 화면을 확인하고 새 요청을 보내세요.',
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
  unsupported: '해당 동작을 처리할 수 없습니다. 편집할 역할과 필요한 화면을 구분해 다시 요청하세요.',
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
  // Chat may require one server-side repair (two 180s attempts plus model lookup).
  const timeout = AbortSignal.timeout(path === '/api/ai/chat' ? 380000 : body ? 38000 : 12000)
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
  return { result, error, status: response.status }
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

const pageKeys = ['id', 'title', 'menuLabel', 'blocks']
const managementKeys = [...pageKeys, 'kind', 'entity', 'path', 'source', 'fields', 'search',
  'columns', 'form', 'actions', 'transitions']

function subset(input: unknown, allowed: string[]) {
  return strings(input) && new Set(input).size === input.length && input.every(name => allowed.includes(name))
}

function validManagement(page: RecordView, role: Role, entity?: Entity) {
  const admin = role === 'admin'
  const notices = page.entity === 'notices'
  const canWrite = entity?.permissions[role].write ?? admin
  if ((!notices && !(entity ? entity.permissions[role].read : admin && page.entity === 'partners')) || page.source !== 'sample'
    || page.path !== (admin ? '/admin/' : '/') + page.entity) return false
  const id = ['id', 'ID', 'number', false]
  const updated = ['updated_at', '최종 수정일', 'datetime', false]
  const fields = notices ? [
    id, ['title', '제목', 'text', true], ['body', '본문', 'textarea', true], ['status', '상태', 'status', false],
    ['created_at', '생성일', 'datetime', false], updated, ['published_at', '게시일', 'datetime', false],
  ] : [id, ...(entity?.fields.map(f => [f.name, f.label, f.type, f.required])
    ?? [['name', '거래처명', 'text', true], ['contact', '연락처', 'text', false]]), updated]
  const form = notices ? ['title', 'body'] : entity?.fields.map(f => f.name) ?? ['name', 'contact']
  const columns = notices ? admin ? ['title', 'status', 'updated_at'] : ['title', 'published_at'] : [...form, 'updated_at']
  const actions = canWrite ? ['create', 'update', 'delete', ...(notices ? ['publish', 'unpublish'] : [])] : []
  if (!Array.isArray(page.fields) || page.fields.length !== fields.length
    || !page.fields.every((field, i) => exact(field, ['name', 'label', 'type', 'required'])
      && [field.name, field.label, field.type, field.required].every((value, j) => value === fields[i][j]))
    || !exact(page.search, ['fields', 'status', 'resetPosition'])
    || page.search.status !== (admin && notices)
    || !(page.search.resetPosition === 'end' || (page.search.status && page.search.resetPosition === 'afterStatus'))
    || !subset(page.search.fields, form) || !page.search.fields.length
    || !subset(page.columns, columns) || !page.columns.length
    || JSON.stringify(page.form) !== JSON.stringify(canWrite ? form : [])
    || !subset(page.actions, actions)) return false
  const transitions = [
    ['draft', 'publish', 'published'], ['published', 'unpublish', 'unpublished'], ['unpublished', 'publish', 'published'],
  ].filter(([, action]) => page.actions.some(name => name === action))
  return Array.isArray(page.transitions) && page.transitions.length === transitions.length
    && page.transitions.every((step, i) => exact(step, ['from', 'action', 'to'])
      && [step.from, step.action, step.to].every((name, j) => name === transitions[i][j]))
}

const reservedPaths = new Set(['admin', 'login', 'logout', 'api', 'auth', 'health', 'docs', 'redoc', 'home', 'ping', 'import'])
const reservedNames = new Set([...reservedPaths,
  'id', 'created_at', 'updated_at', 'published_at', 'users', 'alembic_version', 'metadata', 'registry',
  'constructor', 'prototype', 'password', 'token', 'secret', 'information_schema', 'keys', 'values', 'items',
  'select', 'insert', 'update', 'delete', 'drop', 'alter', 'create', 'truncate', 'table', 'database',
  'oid', 'xmin', 'xmax', 'cmin', 'cmax', 'ctid', 'tableoid',
])

function identifier(name: unknown): name is string {
  return typeof name === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(name)
    && !reservedNames.has(name) && !name.startsWith('pg_')
}

function label(value: unknown) {
  return nonempty(value) && [...value].length <= 120
}

function shape(value: unknown, required: string[], optional: string[]) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && required.every(key => Object.hasOwn(value, key))
    && Object.entries(value).every(([key, item]) => required.includes(key) || (optional.includes(key) && item != null))
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  return Object.keys(a).length === Object.keys(b).length
    && Object.entries(a).every(([key, value]) => Object.hasOwn(b, key) && same(value, (b as Record<string, unknown>)[key]))
}

function validField(field: InputField, standalone = false) {
  if (!shape(field, ['name', 'label', 'type', 'required'], ['unique', 'maxLength', 'min', 'max', 'options', 'placeholder'])
    || !identifier(field.name) || !label(field.label) || typeof field.required !== 'boolean'
    || (field.placeholder !== undefined && !label(field.placeholder))
    || (field.unique !== undefined && typeof field.unique !== 'boolean')) return false
  const { type, min, max, maxLength, options } = field
  if (maxLength !== undefined && (!['text', 'textarea'].includes(type)
    || !Number.isInteger(maxLength) || maxLength < 1 || maxLength > 10000)) return false
  if ((min !== undefined || max !== undefined) && (type !== 'number'
    || [min, max].some(n => n !== undefined && !Number.isFinite(n)) || (min ?? -Infinity) > (max ?? Infinity))) return false
  if (type === 'select') return strings(options) && options.length > 0 && options.length <= 100
    && new Set(options).size === options.length && options.every(item => label(item) && item === item.trim())
  return options === undefined && (['text', 'textarea', 'number', 'date', 'checkbox'].includes(type)
    || (standalone && type === 'file'))
}

function validFields(input: InputField[] | undefined) {
  return Array.isArray(input) && input.length > 0 && input.length <= 50 && input.every(field => validField(field))
    && new Set(input.map(field => field.name)).size === input.length
}

function validEntity(entity: Entity) {
  if (!exact(entity, ['name', 'label', 'path', 'fields', 'permissions']) || !identifier(entity.name)
    || !label(entity.label) || entity.path !== '/' + entity.name || !validFields(entity.fields)
    || entity.fields.some(f => f.unique && ['text', 'textarea'].includes(f.type) && (f.maxLength ?? Infinity) > 500)
    || !exact(entity.permissions, ['user', 'admin'])) return false
  const { user, admin } = entity.permissions
  if (![user, admin].every(p => exact(p, ['read', 'write']) && typeof p.read === 'boolean' && typeof p.write === 'boolean')
    || user.write || (admin.write && !admin.read)) return false
  return entity.name !== 'notices' || (entity.label === '공지' && user.read && admin.write && same(entity.fields, [
    { name: 'title', label: '제목', type: 'text', required: true },
    { name: 'body', label: '본문', type: 'textarea', required: true },
  ]))
}

function validStyle(style: Block['style']) {
  if (!style || typeof style !== 'object' || Array.isArray(style)) return false
  const ranges: Record<string, [number, number]> = { width: [1, 100], height: [24, 1200], fontSize: [10, 96], radius: [0, 64] }
  return Object.entries(style).every(([key, value]) => {
    if (Object.hasOwn(ranges, key)) return typeof value === 'number' && value >= ranges[key][0] && value <= ranges[key][1]
    if (typeof value !== 'string') return false
    if (key === 'color' || key === 'background') return /^#[0-9a-fA-F]{6}$/.test(value)
    if (key === 'tone') return ['default', 'muted', 'primary', 'danger'].includes(value)
    if (key === 'gap') return ['sm', 'md', 'lg'].includes(value)
    return key === 'align' && ['start', 'center', 'end'].includes(value)
  })
}

const blockKeys = ['id', 'type', 'text', 'items', 'columns', 'rows', 'targetPageId']
const extras: Record<Block['type'], string[]> = {
  text: [], list: [], table: [], button: ['action'], input: ['field'], form: ['fields', 'action'],
  layout: ['layout', 'children'], xlsx: ['entity', 'mapping'],
}

function validBlocks(screen: Screen, role: Role, pages: Set<string>, entities: Map<string, Entity>, used: Set<string>) {
  const ids = new Set<string>()
  const mapped = new Set<string>()
  for (const page of screen.pages) {
    const local = new Map<string, Block>()
    function visit(block: Block, depth: number): boolean {
      if (depth > 8 || typeof block?.type !== 'string' || !Object.hasOwn(extras, block.type)
        || !shape(block, blockKeys, ['style', ...extras[block.type]]) || !uniqueId(block.id, ids)
        || (block.style !== undefined && !validStyle(block.style))) return false
      local.set(block.id, block)
      const { type, text, items, columns, rows, targetPageId, action, layout, children, mapping, entity } = block
      if (typeof text !== 'string' || !strings(items) || !strings(columns) || !Array.isArray(rows)
        || (type !== 'list' && items.length) || (type !== 'table' && (columns.length || rows.length))
        || (type === 'table' && !columns.length) || rows.some(row => !strings(row) || row.length !== columns.length)
        || (targetPageId !== '' && (type !== 'button' || action || !pages.has(targetPageId)))) return false
      if (type === 'layout') return !!layout && ['row', 'column', 'card', 'tabs', 'modal'].includes(layout)
        && Array.isArray(children) && !!children.length && children.every(child => visit(child, depth + 1))
      if (type === 'input') return !!block.field && validField(block.field, true)
      if (type === 'form' && !validFields(block.fields)) return false
      if (action !== undefined && (!exact(action, ['type', 'target']) || !nonempty(action.target)
        || (type === 'form' ? action.type !== 'create' : !['navigate', 'submit', 'openModal'].includes(action.type)))) return false
      if (type === 'xlsx' && (entity !== undefined || mapping !== undefined)) {
        const spec = entity && entities.get(entity)
        if (!spec || role !== 'admin' || entity === 'notices' || !spec.permissions.admin.write
          || mapped.has(spec.name) || !Array.isArray(mapping) || mapping.length !== spec.fields.length
          || !mapping.every(m => exact(m, ['column', 'field']) && label(m.column) && m.column.trim() === m.column)
          || !subset(mapping.map(m => m.field), spec.fields.map(f => f.name))
          || new Set(mapping.map(m => m.column)).size !== mapping.length) return false
        mapped.add(spec.name)
        used.add(spec.name)
      }
      return true
    }
    if (!page.blocks.every(block => visit(block, 0))) return false
    for (const { action, fields } of local.values()) {
      if (!action) continue
      const { type, target } = action
      if ((type === 'navigate' && !pages.has(target)) || (type === 'submit' && local.get(target)?.type !== 'form')
        || (type === 'openModal' && local.get(target)?.layout !== 'modal')) return false
      if (type === 'create') {
        const entity = entities.get(target)
        if (role !== 'admin' || target === 'notices' || !entity?.permissions.admin.write || !same(entity.fields, fields)) return false
        used.add(target)
      }
    }
  }
  return [...entities.keys()].every(name => used.has(name))
}

export function validScreen(value: unknown, role?: Role): value is Screen {
  if (!shape(value, [...fields, 'activePageId', 'pages'], ['entities'])) return false
  const screen = value as Screen
  if (screenError(screen) || !Array.isArray(screen.pages)) return false
  const definitions = screen.entities ?? []
  if (!Array.isArray(definitions) || definitions.length > 32 || !definitions.every(validEntity)) return false
  const entities = new Map(definitions.map(entity => [entity.name, entity]))
  if (entities.size !== definitions.length) return false
  const pages = new Set<string>()
  const paths = new Set<string>()
  const used = new Set<string>()
  const target = role ?? (screen.pages.some(page => typeof page?.path === 'string' && page.path.startsWith('/admin/')) ? 'admin' : 'user')
  const prefix = target === 'admin' ? '/admin/' : '/'
  for (const page of screen.pages) {
    if (!(page?.kind === 'manage' ? exact(page, managementKeys) : shape(page, pageKeys, ['path']))
      || !uniqueId(page.id, pages) || /^\s*(?:[a-zA-Z][\p{L}\p{N}_+.-]*:|[/\\]{2})/u.test(page.id)
      || typeof page.title !== 'string' || typeof page.menuLabel !== 'string' || !Array.isArray(page.blocks)
      || (page.id === 'home' && page.title !== screen.title)) return false
    if (page.path !== undefined) {
      if (page.id === 'home' || !uniqueId(page.path, paths) || !page.path.startsWith(prefix)) return false
      const slug = page.path.slice(prefix.length)
      if (!/^[a-z][a-z0-9_-]{0,39}$/.test(slug) || reservedPaths.has(slug)) return false
    }
    if (page.kind === 'manage' && (page.blocks.length || !uniqueId(page.entity, used)
      || !validManagement(page, target, entities.get(page.entity)))) return false
  }
  return pages.has('home') && pages.has(screen.activePageId) && validBlocks(screen, target, pages, entities, used)
}

function compatible(a: Screen, b: Screen) {
  return (a.entities ?? []).every(entity => {
    const other = b.entities?.find(item => item.name === entity.name)
    return !other || same(entity, other)
  })
}

type Included = { include_admin: boolean, include_user: boolean }
type Answer = { pending: Pending, activeId: string }
export class StaleConfirmationError extends Error {
  constructor() { super(errors.stale_confirmation) }
}

type ChatResult = {
  role: Role, screen: Screen, summary: string, applied: string[], deferred: Deferred[]
} & ({ status: 'applied' | 'partial' | 'unchanged', question: null }
  | { status: 'needs_confirmation', question: string, pending: Pending })

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim()
}

function validResult(result: ChatResult, included: Included, target: Screens | Screen, request: string, answer?: Answer) {
  const { role, status, applied, deferred, question } = result
  if (answer && role !== answer.pending.role) return false
  if (Object.keys(result).some(key => !(status === 'needs_confirmation' && key === 'pending')
    && !['role', 'status', 'summary', 'screen', 'applied', 'deferred', 'question',
    'model', 'usage', 'rate_limit'].includes(key)) || (role !== 'admin' && role !== 'user') || !validScreen(result.screen, role)
    || (!('pages' in target) && !compatible(result.screen, target[role === 'admin' ? 'user' : 'admin']))
    || !strings(applied) || !applied.every(nonempty) || !Array.isArray(deferred)
    || !deferred.every(entry => exact(entry, ['item', 'reason', 'next'])
      && [entry.item, entry.reason, entry.next].every(nonempty))) return false
  if (status === 'needs_confirmation') {
    const { pending } = result
    const screen = 'pages' in target ? target : target[role]
    return !applied.length && nonempty(question)
      && exact(pending, ['id', 'request', 'question', 'proposal', 'role', 'pageId', 'screenHash'])
      && [pending.id, pending.proposal, pending.screenHash].every(nonempty)
      && pending.request === (answer?.pending.request ?? request) && pending.question === question
      && pending.role === role && pending.pageId === screen.activePageId && pending.id !== answer?.activeId
  }
  if (status === 'unchanged') return !!answer && !applied.length && !deferred.length && question === null
  return included[role === 'admin' ? 'include_admin' : 'include_user'] && question === null
    && applied.length > 0 && (status === 'applied' ? !deferred.length : status === 'partial' && deferred.length > 0)
}

type ChatArgs = [request: string, previous: Turn | null, model: string | null,
  signal: AbortSignal, onReport: (report: TokenReport) => void, included?: Included, answer?: Answer]
export function requestChat(role: Role, target: Screens, ...args: ChatArgs): Promise<ChatResult>
export function requestChat(role: Role, target: Screen, ...args: ChatArgs): Promise<Pick<ChatResult, 'screen' | 'summary'>>
export async function requestChat(
  role: Role, target: Screens | Screen, request: string, previous: Turn | null, model: string | null,
  signal: AbortSignal, onReport: (report: TokenReport) => void,
  included: Included = { include_admin: true, include_user: true },
  answer?: Answer,
): Promise<ChatResult | Pick<ChatResult, 'screen' | 'summary'>> {
  if (answer && answer.activeId !== answer.pending.id) throw new StaleConfirmationError()
  if (model !== null && !isModelId(model)) throw new Error(errors.model_unavailable)
  const legacy = 'pages' in target
  if (legacy ? !validScreen(target, role) : !validScreen(target.admin, 'admin') || !validScreen(target.user, 'user')
    || !compatible(target.user, target.admin)) {
    throw new Error('현재 페이지와 메뉴, 블록 설정을 확인하세요.')
  }
  const body = JSON.stringify({
    role, request, model: model ?? undefined,
    ...(legacy ? { screen: target } : { screens: target, include_admin: included.include_admin, include_user: included.include_user }),
    previous: !answer && previous ? { request: previous.request, summary: previous.summary } : null,
    ...(answer && { pending: answer.pending, active_confirmation_id: answer.activeId }),
  })
  const report: TokenReport = { latest: null, model: null, limit: null }
  try {
    const { result, error, status } = await requestAI('/api/ai/chat', signal, body)
    signal.throwIfAborted()
    report.latest = usageOf(result?.usage)
    if (isModelId(result?.model) && (!model || result.model === model)) report.model = result.model
    if (status === 409 && result?.code === 'stale_confirmation') throw new StaleConfirmationError()
    if (error) throw new Error(error)
    if (result?.code) throw new Error(errorMessage(result.code) ?? errors.invalid)
    if ((result?.model != null && !report.model) || !nonempty(result?.summary)) throw new Error(errors.invalid)
    if (report.model) report.limit = limitOf(result.rate_limit)
    if (legacy && !result.applied) {
      if (result.status === 'unsupported' || result.status === 'partial') throw new Error(errors.unsupported)
      if ((result.status !== undefined && result.status !== 'ok') || (result.role !== undefined && result.role !== role)
        || !validScreen(result.screen, role)) throw new Error(errors.invalid)
      return { screen: result.screen, summary: result.summary }
    }
    if (!validResult(result, included, target, request, answer) || (legacy && result.role !== role)) throw new Error(errors.invalid)
    return result
  } finally {
    if (!signal.aborted) onReport(report)
  }
}
