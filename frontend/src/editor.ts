import type { Page } from './PageContent'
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
export type Screen = Settings & { activePageId: string, pages: Page[] }
export type Screens = Record<Role, Screen>
export type Turn = { request: string, summary: string }
export type Session = {
  screen: Screen
  turns: Turn[]
  undo: Screen | null
  draft: string
  error: string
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

export function applyTurn(session: Session, screen: Screen, turn: Turn): Session {
  return { screen, turns: [...session.turns, turn], undo: session.screen, draft: '', error: '' }
}

export function undoTurn(session: Session): Session {
  if (!session.undo) return session
  return { screen: session.undo, turns: session.turns.slice(0, -1), undo: null, draft: session.draft, error: '' }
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
