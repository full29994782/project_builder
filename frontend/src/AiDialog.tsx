import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, Expand, LoaderCircle, Shrink, Sparkles, Undo2 } from 'lucide-react'
import { pageName, roles, type Role, type Session } from './editor'
import './ai.css'

type Props = {
  role: Role
  session: Session
  model: string | null
  busy: boolean
  visible: boolean
  onRole: (role: Role) => void
  onPage: (id: string) => void
  onDraft: (draft: string) => void
  onSend: () => void
  onCancel: () => void
  onUndo: () => void
}

export default function AiChat({
  role, session, model, busy, visible, onRole, onPage, onDraft, onSend, onCancel, onUndo,
}: Props) {
  const { screen, draft, turns, undo, error } = session
  const [expanded, setExpanded] = useState(false)
  const history = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const composing = useRef(false)
  const disabled = busy || !draft.trim() || model === ''

  useLayoutEffect(() => {
    const list = history.current
    if (list && visible) list.scrollTop = list.scrollHeight
  }, [role, turns, busy, error, visible, expanded])

  return (
    <section className="chat" aria-label="AI 대화" data-expanded={expanded}>
      <div className="chat-target">
        <select aria-label="대상 역할" value={role} onChange={e => onRole(e.target.value as Role)}>
          <option value="user">사용자</option>
          <option value="admin">관리자</option>
        </select>
        <select aria-label="대상 페이지" value={screen.activePageId} onChange={e => onPage(e.target.value)}>
          {screen.pages.map(page => <option key={page.id} value={page.id}>{pageName(page)}</option>)}
        </select>
      </div>
      <div className="chat-history" ref={history} role="log" aria-label="대화 기록">
        {!turns.length && !busy && (
          <div className="chat-start">
            <Sparkles />
            <h3>어떤 화면을 만들까요?</h3>
            <p>메뉴와 페이지를 만들고 문구, 목록, 표, 이동 버튼을 한 번에 배치할 수 있어요.</p>
            {!draft.trim() && <button type="button" onClick={() => {
              onDraft('공지 페이지를 추가하고 일정과 장소를 표로 보여 줘.\n홈에는 공지 페이지로 가는 버튼을 넣어 줘.')
              input.current?.focus()
            }}>공지 페이지와 이동 버튼 요청 예시</button>}
          </div>
        )}
        {turns.map(({ request, summary }, index) => (
          <article key={index}>
            <p className="chat-request">{request}</p>
            <h3><Sparkles />적용 완료</h3>
            <p>{summary}</p>
            {undo && index === turns.length - 1 &&
              <button className="ai-undo" disabled={busy} onClick={onUndo}><Undo2 />이번 변경 되돌리기</button>}
          </article>
        ))}
        {busy && <p className="chat-status" role="status"><LoaderCircle />화면을 수정하고 있습니다…</p>}
      </div>
      <form className="composer" onSubmit={event => {
        event.preventDefault()
        if (!disabled && !composing.current) onSend()
      }}>
        {model === '' ? <p role="alert">AI 설정에서 모델을 다시 선택하세요.</p>
          : error && <p role="alert">{error}</p>}
        <div className="chat-input">
          <textarea ref={input} aria-label="AI 요청" placeholder="원하는 변경을 입력하세요" rows={3}
            value={draft} readOnly={busy} onChange={e => onDraft(e.target.value)}
            onBlur={() => { composing.current = false }}
            onCompositionStart={() => { composing.current = true }}
            onCompositionEnd={() => { composing.current = false }}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.shiftKey || composing.current
                || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
              event.preventDefault()
              if (!event.repeat) event.currentTarget.form?.requestSubmit()
            }} />
          <div className="chat-actions">
            <button type="button" title={expanded ? '입력 축소' : '입력 확장'} aria-pressed={expanded}
              onClick={() => { setExpanded(!expanded); input.current?.focus() }}>
              {expanded ? <Shrink /> : <Expand />}
            </button>
            <span title={model || '서버 기본 모델'}>{model || '서버 기본 모델'}</span>
            {busy && <button type="button" onClick={onCancel}>취소</button>}
            <button type="submit" className="primary" disabled={disabled}>전송<ArrowUp /></button>
          </div>
        </div>
        <p className="key-hint">Enter 전송 · Shift+Enter 줄바꿈 · 즉시 적용</p>
        <p>현재 요청, {roles[role].label} 화면의 모든 페이지와 설정, 직전 요청과 결과 요약을 OpenAI에 보냅니다. 민감 정보는 제외하세요. 비용이 발생할 수 있습니다.</p>
      </form>
    </section>
  )
}
