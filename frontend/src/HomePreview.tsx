import type { CSSProperties } from 'react'
import { Box, House, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { roles, type Role, type Settings } from './editor'
import type { DrawerProps } from './useDrawerFocus'
import './preview.css'

type Props = {
  role: Role
  settings: Settings
  drawer: boolean
  drawerProps?: DrawerProps
  onOpenMenu: (button: HTMLButtonElement) => void
  onCloseMenu: () => void
  onCollapse: () => void
}

export default function HomePreview({ role, settings, drawer, drawerProps, onOpenMenu, onCloseMenu, onCollapse }: Props) {
  const open = !!drawerProps
  const { title, collapsed, showProfile, showGreeting, greeting, showEmpty } = settings
  const { color, initial, label } = roles[role]
  const page = title.trim() || '홈'
  const toggle = drawer ? '메뉴 열기' : collapsed ? '사이드바 펼치기' : '사이드바 접기'

  return (
    <section
      className="home-preview" aria-label={label + ' 홈 미리보기'}
      style={{ '--home-bg': color } as CSSProperties}
      data-role={role} data-drawer={drawer} data-collapsed={!drawer && collapsed}
    >
      {open && <button className="drawer-shade" tabIndex={-1} aria-label="메뉴 배경 닫기" onClick={onCloseMenu} />}
      {(!drawer || open) && (
        <nav className="home-sidebar" aria-label="미리보기 메뉴" {...drawerProps}>
          <div className="home-brand">
            <Box />
            <strong>Workspace</strong>
            {drawer && <button aria-label="메뉴 닫기" onClick={onCloseMenu}><X /></button>}
          </div>
          <button className="home-link" aria-current="page" title={page} onClick={onCloseMenu}>
            <House /><span>{page}</span>
          </button>
        </nav>
      )}
      <div className="home-view" inert={open}>
        <div className="home-topbar">
          <button
            title={toggle} aria-label={toggle} aria-expanded={drawer ? open : !collapsed}
            onClick={drawer ? (event) => onOpenMenu(event.currentTarget) : onCollapse}
          >
            {drawer ? <Menu /> : collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <strong>{page}</strong>
          {showProfile && <span className="profile"><b>{initial}</b>{label}</span>}
        </div>
        <div className="home-body" role="region" aria-label="홈 본문" tabIndex={showGreeting || showEmpty ? 0 : undefined}>
          {showGreeting && <h2>{greeting} <span>{label}님!</span></h2>}
          {showEmpty && (
            <div className="empty-home">
              <img src="/empty.svg" alt="" />
              <h3>아직 콘텐츠가 없어요</h3>
              <p>추가한 콘텐츠가 이곳에 표시됩니다.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
