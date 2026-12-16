import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronDown, ChevronRight, ChevronUp, CircleHelp, FileText, Layers, ListChecks,
  LockKeyhole, Plus, RotateCw, Settings2, Trash2, X,
} from 'lucide-react'
import { roles, screenLimits, sections, type Role, type Section, type Settings, type Update } from './editor'
import type { DrawerProps } from './useDrawerFocus'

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
  title: string
  selected: Section
  onSelect: (section: Section) => void
  onClose: () => void
}

export function Pages({ drawerProps, title, selected, onSelect, onClose }: PagesProps) {
  const [expanded, setExpanded] = useState(true)

  return (
    <aside className="pages panel" aria-label="페이지와 레이어" {...drawerProps}>
      <h2><FileText />페이지<span className="count">1</span>
        <button className="mobile-control" aria-label="페이지 닫기" onClick={onClose}><X /></button>
      </h2>
      <div className="page-list">
        <button className="current-page" aria-current="page" onClick={() => onSelect('page')}>
          <sections.page.icon /><span>{title}</span>
        </button>
        <button className="add-page" disabled><Plus />페이지 추가<small>준비 중</small></button>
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
      <ApiStatus />
    </aside>
  )
}

type PropertiesProps = {
  drawerProps?: DrawerProps
  role: Role
  section: Section
  settings: Settings
  update: Update
  onClose: () => void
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

function ScreenField({ name, value, update }: {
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
        <input value={value} placeholder={title ? '홈' : '안녕하세요,'}
          aria-describedby={rejected ? 'length-warning' : undefined}
          onChange={event => {
            const text = event.target.value
            const tooLong = [...text].length > max
            setRejected(tooLong)
            if (!tooLong) update({ [name]: text })
          }} />
      </label>
      {rejected && <p role="alert" id="length-warning">{max}자를 초과해 이전 값을 유지했습니다.</p>}
    </div>
  )
}

export function Properties({ drawerProps, role, section, settings, update, onClose }: PropertiesProps) {
  const { color } = roles[role]
  const { icon: Icon, label } = sections[section]

  return (
    <aside className="properties panel" aria-label="속성" {...drawerProps}>
      <h2><Settings2 />속성
        <button className="mobile-control" aria-label="속성 닫기" onClick={onClose}><X /></button>
      </h2>
      <div className="property-group">
        <h3><Icon />{label} 설정</h3>
        {section === 'page' && (
          <>
            <ScreenField name="title" value={settings.title} update={update} />
            <label className="field">경로
              <span className="locked-field"><input value="/" readOnly /><LockKeyhole /></span>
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
        {section === 'body' && (
          <ScreenField name="greeting" value={settings.greeting} update={update} />
        )}
      </div>
      {(section === 'page' || section === 'body') && (
        <>
          <div className="property-group">
            <h3>표시 옵션</h3>
            <Toggle label="인사말" checked={settings.showGreeting} onChange={(showGreeting) => update({ showGreeting })} />
            <Toggle label="빈 화면 안내" checked={settings.showEmpty} onChange={(showEmpty) => update({ showEmpty })} />
          </div>
          <div className="property-group">
            <h3>스타일</h3>
            <div className="value-row">배경색<span className="swatch"><i style={{ background: color }} />{color}</span></div>
          </div>
        </>
      )}
    </aside>
  )
}

export function Requirements() {
  const [items, setItems] = useState<{ id: number, text: string }[]>([])
  const [draft, setDraft] = useState('')
  const [expanded, setExpanded] = useState(true)
  const nextId = useRef(0)
  const listRef = useRef<HTMLUListElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const removedIndex = useRef<number | null>(null)
  const text = draft.trim()

  useLayoutEffect(() => {
    const list = listRef.current
    const index = removedIndex.current
    if (index !== null) {
      removedIndex.current = null
      const next = list?.children[Math.min(index, items.length - 1)]?.querySelector('button')
      const target = next ?? inputRef.current
      target?.focus()
    } else if (list?.lastElementChild) {
      // 목록보다 긴 항목은 첫 줄부터 보이게 한다.
      list.scrollTop = list.scrollHeight - list.lastElementChild.clientHeight
      inputRef.current?.focus({ preventScroll: true })
    }
  }, [items])

  return (
    <section className="requirements" aria-label="요구사항">
      <button className="requirements-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <ListChecks />요구사항<span className="count">{items.length}</span>
        {expanded ? <ChevronDown /> : <ChevronUp />}
      </button>
      {expanded && (
        <>
          {items.length > 0 && (
            <ul ref={listRef}>
              {items.map((item, index) => (
                <li key={item.id}>
                  <span>{item.text}</span>
                  <button title="요구사항 삭제" aria-label={`${index + 1}번 요구사항 삭제`} onClick={() => {
                    removedIndex.current = index
                    setItems(items.filter(({ id }) => id !== item.id))
                  }}><Trash2 /></button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={(event) => {
            event.preventDefault()
            if (!text) return
            setItems([...items, { id: nextId.current++, text }])
            setDraft('')
          }}>
            <input ref={inputRef} aria-label="새 요구사항" placeholder="필요한 기능이나 화면을 입력하세요" value={draft}
              maxLength={500} onChange={(event) => setDraft(event.target.value)} />
            <button className="primary" disabled={!text}><Plus />추가</button>
          </form>
          <p><CircleHelp />새로고침하면 편집 내용이 사라집니다. 저장과 AI 자동 생성은 준비 중입니다.</p>
        </>
      )}
    </section>
  )
}
