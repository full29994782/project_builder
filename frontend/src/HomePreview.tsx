import { useMemo, type CSSProperties } from 'react'
import RecordPage from '../../skeleton/frontend/src/RecordPage'
import type { createSamples } from './samples'
import PageContent from './PageContent'
import { Box, FileText, House, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { currentPage, pageName, roles, type Role, type Screen } from './editor'
import type { DrawerProps } from './useDrawerFocus'
import './preview.css'

type Props = {
  role: Role
  settings: Screen
  onNavigate: (id: string) => void
  drawer: boolean
  drawerProps?: DrawerProps
  onOpenMenu: (button: HTMLButtonElement) => void
  onCloseMenu: () => void
  onCollapse: () => void
  samples: ReturnType<typeof createSamples>
  onInteract: () => void
}

export default function HomePreview({ role, settings, drawer, drawerProps, onNavigate, onOpenMenu, onCloseMenu, onCollapse, samples, onInteract }: Props) {
  const open = !!drawerProps
  const { pages, collapsed, showProfile, showGreeting, greeting, showEmpty } = settings
  const { color, initial, label } = roles[role]
  const page = currentPage(settings)
  const entity = settings.entities?.find(item => page.kind === 'manage' && item.name === page.entity)
  const source = useMemo(() => {
    if (page.kind !== 'manage') return
    if (page.entity === 'notices') return samples.notices(page)
    return entity ? samples.forEntity(entity)(page) : samples.partners(page)
  }, [samples, page, entity])
  const greet = page.id === 'home' && showGreeting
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
          {pages.map(item => {
            const name = item.menuLabel.trim() || pageName(item)
            return (
              <button key={item.id} className="home-link" aria-current={page === item ? 'page' : undefined}
                title={name} aria-label={name} onClick={() => { onNavigate(item.id); onCloseMenu() }}>
                {item.id === 'home' ? <House /> : <FileText />}<span>{name}</span>
              </button>
            )
          })}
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
          <strong>{pageName(page)}</strong>
          {showProfile && <span className="profile"><b>{initial}</b>{label}</span>}
        </div>
        <div key={role + ':' + page.id} className="home-body" role="region" aria-label={pageName(page) + ' 본문'}
          tabIndex={greet || showEmpty || page.blocks.length ? 0 : undefined}>
          {greet && <h2>{greeting} <span>{label}님!</span></h2>}
          {page.kind === 'manage' && source ? (
            <div onClickCapture={onInteract} onChangeCapture={onInteract}>
              <RecordPage key={JSON.stringify([page.fields, page.form])} view={page} entity={entity} source={source} />
            </div>
          ) : <PageContent page={page} pages={pages} onNavigate={onNavigate} entities={settings.entities}
                runtime={{ samples: samples.forEntity }} />}
          {showEmpty && !page.kind && !page.blocks.length && (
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
