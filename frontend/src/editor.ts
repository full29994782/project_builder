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
export type Update = (changes: Partial<Settings>) => void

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
