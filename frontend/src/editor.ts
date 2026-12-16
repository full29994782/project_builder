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
