import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronDown, ChevronRight, ChevronUp, FileText, Layers,
  LockKeyhole, RotateCw, Sparkles, X,
} from 'lucide-react'
import { currentPage, pageName, roles, screenLimits, sections, type Role, type Section, type Screen, type Update } from './editor'
import type { DrawerProps } from './useDrawerFocus'
import type { TokenSummary } from './ai'

const numbers = new Intl.NumberFormat('ko-KR')
const resetTime = new Intl.DateTimeFormat('ko-KR', {
  hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
})

function TokenUsage({ tokens: { latest, total, model, limit } }: { tokens: TokenSummary }) {
  const [expanded, setExpanded] = useState(false)
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (expanded) panel.current?.scrollIntoView({ block: 'nearest' })
  }, [expanded])

  function counts(label: string, usage: TokenSummary['latest']) {
    return (
      <div>
        <dt>{label}</dt>
        <dd>
          <strong>{usage ? numbers.format(usage.total_tokens) : '—'}</strong>
          {expanded && usage && <>
            <span>입력 {numbers.format(usage.input_tokens)}</span>
            <span>출력 {numbers.format(usage.output_tokens)}</span>
          </>}
        </dd>
      </div>
    )
  }

  return (
    <section className="token-usage" ref={panel} aria-label="AI 토큰 사용량">
      <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Sparkles />AI 토큰 사용량{expanded ? <ChevronDown /> : <ChevronUp />}
      </button>
      <dl className="token-counts" aria-live="polite" aria-atomic="true">
        {counts('최근 요청', latest)}
        {counts('이 탭 누적', total)}
      </dl>
      {expanded && (
        <>
          <p className="token-model">최근 모델 <strong>{model ?? '확인 불가'}</strong></p>
          <p>적용 여부와 관계없이 모든 모델의 확인된 사용량을 합산합니다.</p>
          {!limit && <p className="token-limit">호출 한도 잔여 · 확인 불가</p>}
        </>
      )}
      {limit && (
        <div className="token-limit">
          <span>호출 한도 잔여 (토큰)</span>
          <strong>{numbers.format(limit.remaining_tokens)} / {numbers.format(limit.limit_tokens)}</strong>
          <span>{resetTime.format(limit.reset_at_ms)} 초기화 예정</span>
          <p>마지막 응답 · 계정 잔액과 별개</p>
        </div>
      )}
    </section>
  )
}

function ApiStatus() {
  const [status, setStatus] = useState<'확인 중' | '연결됨' | '연결 안 됨'>('확인 중')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)
    let active = true
    fetch('/api/health', { signal: controller.signal })
      .then(async (response) => response.ok && (await response.json()).status === 'ok')
      .then((ok) => { if (active) setStatus(ok ? '연결됨' : '연결 안 됨') })
      .catch(() => { if (active) setStatus('연결 안 됨') })
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      controller.abort()
      clearTimeout(timer)
    }
  }, [attempt])

  return (
    <div className="api-status">
      <span data-state={status} role="status">API {status}</span>
      <button
        title="API 연결 다시 확인" aria-disabled={status === '확인 중'}
        onClick={() => {
          if (status === '확인 중') return
          setStatus('확인 중')
          setAttempt(attempt + 1)
        }}
      >
        <RotateCw />
      </button>
    </div>
  )
}

type PagesProps = {
  drawerProps?: DrawerProps
  tokens: TokenSummary
  screen: Screen
  onNavigate: (id: string) => void
  selected: Section
  onSelect: (section: Section) => void
  onClose: () => void
}

export function Pages({ drawerProps, screen, selected, tokens, onNavigate, onSelect, onClose }: PagesProps) {
  const [expanded, setExpanded] = useState(true)

  return (
    <aside className="pages panel" aria-label="페이지와 레이어" {...drawerProps}>
      <h2><FileText />페이지<span className="count">{screen.pages.length}</span>
        <button className="mobile-control" aria-label="페이지 닫기" onClick={onClose}><X /></button>
      </h2>
      <div className="page-list">
        {screen.pages.map(page => {
          const active = page.id === screen.activePageId
          const Icon = page.id === 'home' ? sections.page.icon : FileText
          return (
            <button key={page.id} className={active ? 'current-page' : undefined}
              aria-current={active ? 'page' : undefined} title={pageName(page)}
              onClick={() => { onNavigate(page.id); onSelect('page') }}>
              <Icon /><span>{pageName(page)}</span>
            </button>
          )
        })}
      </div>
      <div className="layers">
        <button className="layers-toggle" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
          <Layers />레이어{expanded ? <ChevronDown /> : <ChevronRight />}
        </button>
        {expanded && (
          <div className="tree">
            {(['header', 'sidebar', 'body'] as const).map((id) => {
              const { label, icon: Icon } = sections[id]
              return (
                <button key={id} aria-pressed={selected === id} onClick={() => onSelect(id)}>
                  <Icon />{label}
                </button>
              )
            })}
          </div>
        )}
      </div>
      <TokenUsage tokens={tokens} />
      <ApiStatus />
    </aside>
  )
}

type PropertiesProps = {
  role: Role
  section: Section
  settings: Screen
  update: Update
}

function Toggle({ label, checked, onChange }: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <label className="switch-row">
      {label}
      <input type="checkbox" role="switch" checked={checked}
        onChange={(event) => onChange(event.target.checked)} />
    </label>
  )
}

function ScreenField({ name, value, update, home = true }: {
  home?: boolean
  name: keyof typeof screenLimits
  value: string
  update: Update
}) {
  const [rejected, setRejected] = useState(false)
  const max = screenLimits[name]
  const title = name === 'title'
  return (
    <div className="field">
      <label>{title ? '페이지 이름' : '인사말 문구'}
        <input value={value} placeholder={title ? home ? '홈' : '제목 없음' : '안녕하세요,'}
          aria-describedby={rejected ? 'length-warning' : undefined}
          onChange={event => {
            const text = event.target.value
            const tooLong = home && [...text].length > max
            setRejected(tooLong)
            if (!tooLong) update({ [name]: text })
          }} />
      </label>
      {rejected && <p role="alert" id="length-warning">{max}자를 초과해 이전 값을 유지했습니다.</p>}
    </div>
  )
}

export function Properties({ role, section, settings, update }: PropertiesProps) {
  const page = currentPage(settings)
  const home = page.id === 'home'
  const { color } = roles[role]
  const { icon: Icon, label } = sections[section]

  return (
    <div className="property-content">
      <div className="property-group">
        <h3><Icon />{label} 설정</h3>
        {section === 'page' && (
          <>
            <ScreenField name="title" home={home} value={page.title} update={update} />
            <label className="field">메뉴 이름
              <input value={page.menuLabel} placeholder={pageName(page)}
                onChange={event => update({ menuLabel: event.target.value })} />
            </label>
            <label className="field">역할 경로
              <span className="locked-field"><input value={page.path ?? (role === 'user' ? '/' : '/admin')} readOnly /><LockKeyhole /></span>
            </label>
          </>
        )}
        {section === 'header' && (
          <>
            <div className="value-row">높이<span>56 px</span></div>
            <Toggle label="프로필 표시" checked={settings.showProfile} onChange={(showProfile) => update({ showProfile })} />
          </>
        )}
        {section === 'sidebar' && (
          <>
            <div className="value-row">펼친 너비<span>220 px</span></div>
            <div className="value-row">접힌 너비<span>72 px</span></div>
            <Toggle label="사이드바 접기" checked={settings.collapsed} onChange={(collapsed) => update({ collapsed })} />
            <p>1024px 미만이거나 모바일 보기일 때는 메뉴 버튼으로 열 수 있습니다.</p>
          </>
        )}
        {section === 'body' && home && (
          <ScreenField name="greeting" value={settings.greeting} update={update} />
        )}
        {section === 'body' && (page.kind === 'manage' ? <p>여기서는 샘플로 검색과 상세 보기를 확인합니다. 실제 데이터는 생성한 앱에서 관리하세요.</p>
          : <p>현재 페이지의 본문 블록 {page.blocks.length}개를 AI 대화에서 추가·수정·삭제할 수 있습니다.</p>)}
      </div>
      {(section === 'page' || section === 'body') && (
        <>
          <div className="property-group">
            <h3>{roles[role].label} 화면 표시 옵션</h3>
            <Toggle label="홈 인사말" checked={settings.showGreeting} onChange={(showGreeting) => update({ showGreeting })} />
            <Toggle label="빈 화면 안내" checked={settings.showEmpty} onChange={(showEmpty) => update({ showEmpty })} />
          </div>
          <div className="property-group">
            <h3>스타일</h3>
            <div className="value-row">배경색<span className="swatch"><i style={{ background: color }} />{color}</span></div>
          </div>
        </>
      )}
    </div>
  )
}
