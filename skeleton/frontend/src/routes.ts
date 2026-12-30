import type { Page } from './PageContent'
import type { Entity } from './records'
import project from './generated.json'

type Screen = typeof project.screen & { activePageId: string, pages: Page[], entities?: Entity[] }
const { screens } = project as unknown as { screens?: Partial<Record<'user' | 'admin', Screen>> }

export function roleScreen(admin: boolean): Screen {
  return screens?.[admin ? 'admin' : 'user'] ?? {
    ...project.screen, activePageId: 'home',
    pages: [{ id: 'home', title: project.screen.title, menuLabel: project.screen.title, blocks: [] }],
  }
}

// Resolve only paths declared by this role. Page IDs and query strings never become URLs.
export function route(path: string, admin: boolean, selected?: string) {
  const screen = roleScreen(admin)
  const base = admin ? '/admin' : '/'
  if (path === base || (admin && path === '/admin/')) {
    const page = screen.pages.find(item => item.id === (selected ?? screen.activePageId)) ?? screen.pages[0]
    return { page, detailId: undefined }
  }
  if (path.startsWith('/admin/') !== admin) return
  const normalized = path.replace(/\/$/, '')
  const exact = screen.pages.find(item => item.path === normalized)
  if (exact) return { page: exact, detailId: undefined }
  const match = /^(\/[a-z][a-z0-9_]*)\/([1-9]\d*)$/.exec(normalized)
  if (!admin && match) {
    const page = screen.pages.find(item => item.kind === 'manage' && item.path === match[1])
    const detailId = Number(match[2])
    if (page && Number.isSafeInteger(detailId)) return { page, detailId }
  }
}
