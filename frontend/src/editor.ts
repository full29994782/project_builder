import type { Page } from './PageContent'
import type { Entity } from '../../skeleton/frontend/src/records'
import { House, LayoutPanelTop, PanelLeft, PanelTop } from 'lucide-react'

export const sections = {
  page: { label: '페이지', icon: House },
  header: { label: '상단바', icon: PanelTop },
  sidebar: { label: '사이드바', icon: PanelLeft },
  body: { label: '본문', icon: LayoutPanelTop },
}

export type Section = keyof typeof sections
export type Role = 'user' | 'admin'

export const roles = {
  user: { label: '사용자', color: '#F6F8FC', initial: 'U' },
  admin: { label: '관리자', color: '#14185A', initial: 'A' },
}

export const initialSettings = {
  title: '홈',
  greeting: '안녕하세요,',
  showGreeting: true,
  showEmpty: true,
  showProfile: true,
  collapsed: false,
}

export type Settings = typeof initialSettings
type Changes = Partial<Settings> & { menuLabel?: string }
export type Update = (changes: Changes) => void
export type Screen = Settings & { activePageId: string, pages: Page[], entities?: Entity[] }
export type Screens = Record<Role, Screen>
export type Deferred = { item: string, reason: string, next: string }
export type ChatAction = '예' | '아니요' | 'include' | 'new'
export type Turn = {
  request: string
  answer?: string
  summary: string
  applied?: string[]
  deferred?: Deferred[]
  pageId?: string
  origin?: { role: Role, section: Section }
}
export type Pending = {
  id: string
  request: string
  question: string
  proposal: string
  role: Role
  pageId: string
  screenHash: string
}
type Question = {
  kind: 'question'
  request: string
  question: string
  deferred: Deferred[]
}
type Note = { kind: 'note', request?: string, summary: string }
type Applied = Turn & { kind: 'applied' }
export type Session = {
  screen: Screen
  turns: (Applied | Question | Note)[]
  undo: Screen | null
  draft: string
  error: string
  confirmation?: { pending: Pending, include?: Role }
}

export function newSession(): Session {
  return {
    screen: {
      ...initialSettings, activePageId: 'home',
      pages: [{ id: 'home', title: '홈', menuLabel: '홈', blocks: [] }],
    },
    turns: [], undo: null, draft: '', error: '',
  }
}

export function currentPage(screen: Screen) {
  return screen.pages.find(page => page.id === screen.activePageId)!
}

export function pageName(page: Page) {
  return page.title.trim() || (page.id === 'home' ? '홈' : '제목 없음')
}

// Keep a custom menu label independent once it differs from the page title.
function editScreen(screen: Screen, id: string, { title, menuLabel, ...changes }: Changes): Screen {
  const pages = screen.pages.map(page => {
    if (page.id !== id || (title === undefined && menuLabel === undefined)) return page
    const name = title ?? page.title
    return { ...page, title: name, menuLabel: menuLabel ?? (page.menuLabel === page.title ? name : page.menuLabel) }
  })
  return { ...screen, ...changes, pages, title: id === 'home' ? title ?? screen.title : screen.title }
}

export function manualEdit(session: Session, changes: Changes): Session {
  const { screen, undo } = session
  // Apply manual edits to the same surviving page in the undo snapshot too.
  return {
    ...session, screen: editScreen(screen, screen.activePageId, changes),
    undo: undo && editScreen(undo, screen.activePageId, changes),
  }
}

// Only applied changes provide undo snapshots and the previous edit sent to the server.
export function lastChange({ turns }: Session) {
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i]
    if (turn.kind === 'applied') return turn
  }
  return null
}

export function askConfirmation(
  session: Session, request: string, pending: Pending, deferred: Deferred[], include?: Role,
): Session {
  const question: Question = { kind: 'question', request, question: pending.question, deferred }
  return { ...session, turns: [...session.turns, question], confirmation: { pending, include }, error: '' }
}

export function closeConfirmation(session: Session, summary: string, request?: string): Session {
  if (!session.confirmation) return session
  return {
    ...session, turns: [...session.turns, { kind: 'note', request, summary }],
    confirmation: undefined, error: '',
  }
}

export function applyTurn(session: Session, screen: Screen, turn: Turn): Session {
  return { screen, turns: [...session.turns, { ...turn, kind: 'applied' }], undo: session.screen, draft: session.draft, error: '' }
}

export function undoTurn(session: Session): Session {
  if (!session.undo) return session
  const previous = lastChange(session)
  const { turns } = closeConfirmation(session, '화면을 되돌려 답변 대기를 종료했습니다.')
  const history = turns.slice()
  if (previous) {
    const index = history.lastIndexOf(previous)
    if (previous.answer) history[index] = { kind: 'note', request: previous.answer, summary: '변경을 되돌렸습니다.' }
    else history.splice(index, 1)
  }
  return { screen: session.undo, turns: history, undo: null, draft: session.draft, error: '' }
}

export const screenLimits = { title: 24, greeting: 50 }

export function screenError(screen: Settings) {
  if (typeof screen.title !== 'string' || [...screen.title].length > screenLimits.title) {
    return `페이지 이름을 ${screenLimits.title}자 이내로 수정하세요.`
  }
  if (typeof screen.greeting !== 'string' || [...screen.greeting].length > screenLimits.greeting) {
    return `인사말을 ${screenLimits.greeting}자 이내로 수정하세요.`
  }
  if ([screen.showGreeting, screen.showEmpty, screen.showProfile, screen.collapsed]
    .some(value => typeof value !== 'boolean')) return '홈 표시 옵션과 사이드바 설정을 확인하세요.'
}
