import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft, ChevronRight, CloudOff, Eye, Files, FolderPlus, Monitor, Settings2,
  ShieldCheck, Smartphone, Sparkles, UserRound,
} from 'lucide-react'
import {
  applyTurn, askConfirmation, closeConfirmation, lastChange, manualEdit, newSession, roles, undoTurn,
  type ChatAction, type Role, type Section, type Session, type Update,
} from './editor'
import { addReport, readModel, readTokens, requestChat, saveTokens, StaleConfirmationError } from './ai'
import AiSettingsDialog from './AiSettingsDialog'
import AiChat from './AiDialog'
import { Pages, Properties } from './Panels'
import HomePreview from './HomePreview'
import ProjectDialog, { type RoleOptions } from './ProjectDialog'
import type { Generation } from './projects'
import { useDrawerFocus } from './useDrawerFocus'
import { createSamples } from './samples'

const drawerQuery = window.matchMedia('(width < 1024px)')
type Drawer = 'pages' | 'properties' | 'menu'

function App() {
  const [role, setRole] = useState<Role>('user')
  const [sessions, setSessions] = useState(() => ({ user: newSession(), admin: newSession() }))
  const [samples] = useState(createSamples)
  const session = sessions[role]
  const settings = session.screen
  const [tab, setTab] = useState<'chat' | 'properties'>('chat')
  const [width, setWidth] = useState<number>()
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const draftVersion = useRef(0)
  const [section, setSection] = useState<Section>('page')
  const [preview, setPreview] = useState(false)
  const [editingModel, setEditingModel] = useState(false)
  const [model, setModel] = useState(readModel)
  const [tokens, setTokens] = useState(readTokens)
  const [creating, setCreating] = useState(false)
  const [lastGeneration, setLastGeneration] = useState<Generation | null>(null)
  const [included, setIncluded] = useState<RoleOptions>({ include_frontend: true, include_user: true, include_admin: true })
  const latest = useRef({ sessions, role, section, included })
  useLayoutEffect(() => { latest.current = { sessions, role, section, included } }, [sessions, role, section, included])
  const [phone, setPhone] = useState(false)
  const [narrow, setNarrow] = useState(drawerQuery.matches)
  const pagesButton = useRef<HTMLButtonElement>(null)
  const propertiesButton = useRef<HTMLButtonElement>(null)
  const [activeDrawer, setActiveDrawer] = useState<Drawer | null>(null)
  const panel = activeDrawer === 'menu' ? null : activeDrawer
  const closeDrawer = () => setActiveDrawer(null)
  const { triggerRef, drawerProps } = useDrawerFocus(activeDrawer, closeDrawer)

  useEffect(() => saveTokens(tokens), [tokens])
  useEffect(() => () => pending.current?.abort(), [])

  const checkLimitModel = useCallback((current: string | null) => {
    setTokens(prev => prev.limit && current !== prev.model ? { ...prev, limit: null } : prev)
  }, [])

  useEffect(() => {
    const limit = tokens.limit
    if (!limit) return
    const expire = () => setTokens(prev => prev.limit === limit ? { ...prev, limit: null } : prev)
    const onResume = () => {
      if (Date.now() >= limit.reset_at_ms) expire()
    }
    const timer = setTimeout(expire, Math.max(0, limit.reset_at_ms - Date.now()))
    document.addEventListener('visibilitychange', onResume)
    window.addEventListener('pageshow', onResume)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onResume)
      window.removeEventListener('pageshow', onResume)
    }
  }, [tokens.limit])

  function openDrawer(name: Drawer, button: HTMLButtonElement) {
    triggerRef.current = button
    setActiveDrawer(name)
  }

  function dismissDrawer() {
    triggerRef.current = null
    closeDrawer()
  }

  useEffect(() => {
    const resize = () => {
      if (drawerQuery.matches) {
        // 고정 패널이 숨겨지기 전에 그 안에 있던 초점만 옮긴다.
        const focused = document.activeElement
        if (focused?.closest('.pages')) pagesButton.current?.focus()
        if (focused?.closest('.properties')) propertiesButton.current?.focus()
        if (focused?.closest('.home-sidebar')) {
          focused.closest('.home-preview')?.querySelector<HTMLButtonElement>('.home-topbar button')?.focus()
        }
      }
      setNarrow(drawerQuery.matches)
      setActiveDrawer(null)
    }
    drawerQuery.addEventListener('change', resize)
    return () => drawerQuery.removeEventListener('change', resize)
  }, [])

  function selectSection(next: Section) {
    cancel('선택 영역이 바뀌어 응답을 적용하지 않았습니다. 현재 화면을 확인하고 다시 보내세요.')
    setSection(next)
    setTab('properties')
    if (narrow) setActiveDrawer('properties')
  }

  function change(transform: (current: Session) => Session) {
    setSessions(all => ({ ...all, [role]: transform(all[role]) }))
  }

  function cancel(message = '대기 중인 응답을 취소했습니다. 이미 보낸 요청은 처리될 수 있습니다.') {
    if (!pending.current) return
    pending.current.abort()
    setTokens(prev => addReport(prev, { latest: null, model: null, limit: null }))
    pending.current = null
    setBusy(false)
    change(current => ({ ...closeConfirmation(current, '답변 대기를 종료했습니다.'), error: message }))
  }

  function dismissQuestion(message: string) {
    if (session.confirmation) change(current => closeConfirmation(current, message))
  }

  function switchRole(next: Role) {
    if (next === role) return
    cancel('역할이 바뀌어 응답을 적용하지 않았습니다. 요청을 다시 보낼 수 있습니다.')
    dismissQuestion('역할이 바뀌어 답변 대기를 종료했습니다.')
    setRole(next)
  }

  function navigate(id: string) {
    if (id === settings.activePageId || !settings.pages.some(page => page.id === id)) return
    cancel('페이지가 바뀌어 응답을 적용하지 않았습니다. 대상을 확인하고 다시 보내세요.')
    dismissQuestion('페이지가 바뀌어 답변 대기를 종료했습니다.')
    change(current => ({ ...current, screen: { ...current.screen, activePageId: id } }))
    setSection('page')
  }

  const update: Update = changes => {
    cancel('화면을 직접 수정해 응답을 적용하지 않았습니다. 요청을 다시 보낼 수 있습니다.')
    dismissQuestion('화면을 직접 수정해 답변 대기를 종료했습니다.')
    change(current => manualEdit(current, changes))
  }

  function undo() {
    const origin = lastChange(session)?.origin
    change(undoTurn)
    setSection(origin?.section ?? 'page')
    if (origin) setRole(origin.role)
  }

  async function send(action?: ChatAction) {
    const prompt = session.confirmation?.pending
    const activeId = latest.current.sessions[role].confirmation?.pending.id
    if (pending.current || model === '' || latest.current.role !== role || prompt?.id !== activeId
      || (action && !prompt)) return
    const include = action === 'include' ? session.confirmation?.include : undefined
    const restart = !!include || action === 'new'
    const answer = !restart && prompt && activeId ? { pending: prompt, activeId } : undefined
    const quick = action === '예' || action === '아니요'
    const request = quick ? action : include && prompt ? prompt.request : session.draft
    if (!request.trim()) return
    const version = draftVersion.current
    const selection = include ? { ...included, include_frontend: true, ['include_' + include]: true } : included
    if (include) setIncluded(selection)
    if (restart) dismissQuestion('새 요청을 시작했습니다.')
    const screens = { user: sessions.user.screen, admin: sessions.admin.screen }
    // Screens are immutable. Every selection, option or editing event invalidates this request.
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    change(current => ({ ...current, error: '' }))
    try {
      const result = await requestChat(role, screens, request, lastChange(session),
        model, controller.signal, report => setTokens(prev => addReport(prev, report)), selection, answer)
      if (controller.signal.aborted || pending.current !== controller) return
      const current = latest.current
      if (screens.user !== current.sessions.user.screen || screens.admin !== current.sessions.admin.screen
        || role !== current.role || section !== current.section || current.included !== selection
        || current.sessions[role].confirmation?.pending.id !== answer?.activeId) {
        cancel('화면이 바뀌어 적용하지 않았습니다. 현재 화면을 확인하고 다시 보내세요.')
        return
      }
      // A later draft can even have the same text as the one sent.
      const untouched = version === draftVersion.current
      const received = (source: Session) => untouched && source.draft === request ? { ...source, draft: '' } : source
      const { role: target, screen, summary, applied, deferred, status } = result
      if (status === 'needs_confirmation') {
        const includeRole = !selection[`include_${target}`] ? target : undefined
        change(current => askConfirmation(received(current), request, result.pending, deferred, includeRole))
        return
      }
      if (status === 'unchanged') {
        change(current => closeConfirmation(received(current), summary, request))
        return
      }
      const turn = {
        request: answer?.pending.request ?? request, summary, applied, deferred,
        pageId: screen.activePageId, origin: { role, section },
      }
      setSessions(all => {
        const source = received(all[role])
        if (target === role) return {
          ...all, [role]: applyTurn(source, screen, { ...turn, answer: answer && request }),
        }
        return {
          ...all, [role]: closeConfirmation(source, `${roles[target].label} 화면에 적용했습니다.`, request),
          [target]: applyTurn(all[target], screen, turn),
        }
      })
      setRole(target)
      setSection('page')
    } catch (error) {
      if (controller.signal.aborted || pending.current !== controller) return
      const restore = (quick || include) && !session.draft && version === draftVersion.current
      change(current => ({
        ...(error instanceof StaleConfirmationError ? closeConfirmation(current, '확인 질문이 만료되었습니다.') : current),
        draft: restore ? request : current.draft, error: (error as Error).message,
      }))
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  function resizePanel(value: number) {
    setWidth(Math.min(680, window.innerWidth - 660, Math.max(312, value)))
  }

  const drawer = narrow || (phone && !preview)
  const roleButtons = (
    <div className="segmented roles" role="group" aria-label="미리보기 역할">
      {(['user', 'admin'] as const).map((item) => (
        <button key={item} aria-pressed={role === item} onClick={() => { dismissDrawer(); switchRole(item) }}>
          {item === 'user' ? <UserRound /> : <ShieldCheck />}
          {roles[item].label}
        </button>
      ))}
    </div>
  )

  return (
    <div className={preview ? 'app expanded' : 'app'}>
      <header className="app-header">
        <h1 aria-label="Project Builder"><img src="/mark.svg" alt="" /><span>Project Builder</span></h1>
        <ChevronRight className="breadcrumb" />
        <span className="project-title">새 프로젝트</span>
        {preview ? roleButtons : (
          <span className="local-note" title="새로고침하면 편집 내용이 사라집니다">
            <CloudOff /> 임시 편집
          </span>
        )}
        {!preview && (
          <button className="ai-settings" disabled={busy} aria-haspopup="dialog"
            onClick={() => { dismissDrawer(); setEditingModel(true) }}>
            <Sparkles />AI 설정
          </button>
        )}
        {!preview && (
          <button className="create-project" disabled={busy} aria-haspopup="dialog"
            onClick={() => { cancel('생성 설정을 열어 응답을 적용하지 않았습니다. 설정을 확인하고 다시 보내세요.'); dismissDrawer(); setCreating(true) }}>
            <FolderPlus />프로젝트 생성
          </button>
        )}
        <button className="primary" aria-label={preview ? '편집기로' : '미리보기'} onClick={() => {
          cancel('보기가 바뀌어 응답을 적용하지 않았습니다. 현재 화면을 확인하고 다시 보내세요.')
          dismissDrawer()
          setPreview(!preview)
        }}>
          {preview ? <><ArrowLeft /> 편집기로</> : <><Eye /><span>미리보기</span></>}
        </button>
      </header>
      {editingModel && (
        <AiSettingsDialog model={model} onClose={() => setEditingModel(false)} onCheck={checkLimitModel}
          onSave={next => { checkLimitModel(null); setModel(next); setEditingModel(false) }} />
      )}
      {creating && (
        <ProjectDialog screens={{ user: sessions.user.screen, admin: sessions.admin.screen }} roles={included} resume={lastGeneration} onClose={(generation, selected) => {
          setLastGeneration(generation)
          if (selected.include_admin !== included.include_admin || selected.include_user !== included.include_user) {
            dismissQuestion('프로젝트 구성이 바뀌어 답변 대기를 종료했습니다.')
          }
          setIncluded(selected)
          setCreating(false)
        }} />
      )}

      <div className="workspace" data-panel={panel} data-narrow={narrow}
        style={width ? { '--side-width': width + 'px' } as CSSProperties : undefined}>
        {panel && <button className="panel-shade" tabIndex={-1} aria-label="패널 닫기" onClick={closeDrawer} />}
        <Pages
          screen={settings} onNavigate={navigate} selected={section} tokens={tokens}
          drawerProps={panel === 'pages' ? drawerProps : undefined}
          onSelect={selectSection} onClose={closeDrawer}
        />
        <main inert={!!panel}>
          {!preview && (
            <div className="toolbar">
              <button ref={pagesButton} className="mobile-control" aria-label="페이지 목록" onClick={(event) => openDrawer('pages', event.currentTarget)}>
                <Files />
              </button>
              <div className="segmented devices" role="group" aria-label="미리보기 화면 크기">
                <button aria-pressed={!phone} title="화면에 맞춤" onClick={() => { dismissDrawer(); setPhone(false) }}>
                  <Monitor />
                </button>
                <button aria-pressed={phone} title="모바일" onClick={() => { dismissDrawer(); setPhone(true) }}>
                  <Smartphone />
                </button>
              </div>
              {roleButtons}
              <button ref={propertiesButton} className="mobile-control" aria-label="AI 대화와 속성 열기" onClick={(event) => openDrawer('properties', event.currentTarget)}>
                <Sparkles />
              </button>
            </div>
          )}
          <div className={phone && !preview ? 'stage phone' : 'stage'}>
            <HomePreview
              role={role} settings={settings} drawer={drawer} onNavigate={navigate}
              samples={samples} onInteract={() => cancel('목록을 조작해 응답을 적용하지 않았습니다. 현재 화면을 확인하고 다시 보내세요.')}
              drawerProps={activeDrawer === 'menu' ? drawerProps : undefined}
              onOpenMenu={(button) => openDrawer('menu', button)} onCloseMenu={closeDrawer}
              onCollapse={() => update({ collapsed: !settings.collapsed })}
            />
          </div>
        </main>
        <aside className="properties panel" aria-label="AI 대화와 속성"
          {...(panel === 'properties' ? drawerProps : {})}>
          <div className="side-tabs" role="group" aria-label="편집 도구">
            <button className="mobile-control" aria-label="편집 도구 닫기" onClick={closeDrawer}>
              <ArrowLeft />
            </button>
            <button aria-pressed={tab === 'chat'} onClick={() => setTab('chat')}><Sparkles />AI 대화</button>
            <button aria-pressed={tab === 'properties'} onClick={() => setTab('properties')}><Settings2 />속성</button>
          </div>
          {tab === 'chat' ? (
            <AiChat role={role} session={session} model={model} busy={busy} visible={!preview && (!narrow || !!panel)}
              onRole={switchRole} onPage={navigate} onDraft={draft => {
                draftVersion.current++
                change(current => ({ ...current, draft, error: '' }))
              }}
              onView={id => { navigate(id); closeDrawer() }}
              onSend={send} onCancel={() => pending.current ? cancel() : dismissQuestion('답변을 취소했습니다.')} onUndo={undo} />
          ) : (
            <Properties key={role + ':' + settings.activePageId} role={role} section={section}
              settings={settings} update={update} />
          )}
          <div role="separator" tabIndex={0} aria-label="오른쪽 패널 너비" aria-orientation="vertical"
            className="resize-handle" aria-valuemin={312} aria-valuemax={680} aria-valuenow={width ?? 360}
            onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId) }}
            onPointerMove={event => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) resizePanel(window.innerWidth - event.clientX)
            }}
            onDoubleClick={() => setWidth(undefined)}
            onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              event.preventDefault()
              resizePanel(event.currentTarget.parentElement!.offsetWidth + (event.key === 'ArrowLeft' ? 24 : -24))
            }} />
        </aside>
      </div>
    </div>
  )
}

export default App
