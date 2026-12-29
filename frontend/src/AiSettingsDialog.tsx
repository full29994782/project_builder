import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { RefreshCw, RotateCcw, Sparkles, X } from 'lucide-react'
import { requestModels, saveModel, type ModelSettings } from './ai'
import './ai.css'

type Props = {
  model: string | null
  onCheck: (current: string | null) => void
  onSave: (model: string | null) => void
  onClose: () => void
}

function lookupMessage(models: string[] | null | undefined, unavailable: boolean) {
  if (!models) return '목록 조회를 누르면 OpenAI 계정에서 사용 가능한 모델을 확인합니다. 편집 내용은 보내지 않습니다.'
  if (!models.length) return '이 계정에서 사용할 수 있는 대화 모델이 없습니다. 서버의 키와 접근 권한을 확인하세요.'
  if (unavailable) return '선택한 모델을 사용할 수 없습니다. 목록에서 다른 모델을 선택하세요.'
  return `계정에서 지원 모델 ${models.length}개를 확인했습니다. 대화 요청을 보낼 때 접근 권한을 다시 확인합니다.`
}

export default function AiSettingsDialog({ model, onCheck, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(model)
  const [info, setInfo] = useState<ModelSettings | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [storageError, setStorageError] = useState(false)

  useLayoutEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    modal.querySelector('h2')?.focus()
    return () => modal.close()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    // Opening the dialog reads local configuration only.
    requestModels(attempt > 0, signal)
      .then(result => {
        if (signal.aborted) return
        const current = model ?? result.defaultModel
        onCheck(result.error || (result.models && !result.models.includes(current ?? '')) ? null : current)
        setInfo(result)
        setError(result.error)
      })
      .catch((reason: Error) => {
        if (signal.aborted) return
        onCheck(null)
        setInfo(null)
        setError(reason.message)
      })
      .finally(() => { if (!signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [attempt, model, onCheck])

  const server = info ? info.defaultModel ?? '지원하지 않는 모델' : busy ? '확인 중…' : '확인 불가'
  const models = info?.models
  const missing = draft !== null && !models?.includes(draft)
  const unavailable = !!models && !models.includes(draft ?? info?.defaultModel ?? '')
  const canSave = draft !== model && (draft === null || (!busy && !missing))
  const status = busy ? (attempt ? 'OpenAI에서 모델 목록을 조회하고 있습니다.' : '서버 설정을 확인하고 있습니다.')
    : lookupMessage(models, unavailable)

  function save() {
    if (!canSave) return
    try {
      saveModel(draft)
    } catch {
      setStorageError(true)
      return
    }
    onSave(draft)
  }

  return (
    <dialog className="ai-dialog model-dialog" ref={dialog} aria-labelledby="model-title"
      onCancel={event => { event.preventDefault(); onClose() }}>
      <header>
        <Sparkles />
        <h2 id="model-title" tabIndex={-1}>AI 설정</h2>
        <button aria-label="AI 설정 닫기" onClick={onClose}><X /></button>
      </header>
      <div className="ai-body">
        <dl className="model-summary">
          <div>
            <dt>현재 모델 <span>{model === null ? '기본값' : '직접 선택'}</span></dt>
            <dd>{model === '' ? '다시 선택 필요' : model ?? server}</dd>
          </div>
          <div>
            <dt>서버 기본값</dt>
            <dd>{server}</dd>
          </div>
        </dl>
        <div className="model-heading">
          <label htmlFor="model-select">대화 모델</label>
          <button aria-disabled={busy} onClick={() => {
            if (busy) return
            setError('')
            setBusy(true)
            setAttempt(attempt + 1)
          }}><RefreshCw />{attempt || error ? '다시 조회' : '목록 조회'}</button>
        </div>
        <select id="model-select" aria-describedby="model-status" value={draft ?? 'default'}
          disabled={busy || !models?.length}
          onChange={event => setDraft(event.target.value === 'default' ? null : event.target.value)}>
          <option value="default">서버 기본값 사용</option>
          {missing && <option value={draft} disabled>{draft || '다시 선택 필요'}</option>}
          {models?.map(id => <option key={id} value={id}>{id}</option>)}
        </select>
        <p id="model-status" role={error || (!busy && unavailable) ? 'alert' : 'status'}>{error || status}</p>
        <p className="model-hint">
          {draft === null ? '서버 기본값을 사용하면 서버에서 모델을 바꿀 때 자동으로 반영됩니다.'
            : '직접 선택한 모델 ID만 이 브라우저에 저장합니다. 새로고침 후에도 유지됩니다.'}
        </p>
        {storageError && <p role="alert">저장하지 못했습니다. 브라우저의 사이트 데이터 저장 권한을 확인하세요.</p>}
      </div>
      <footer>
        <button className="model-reset" disabled={draft === null} onClick={() => setDraft(null)}>
          <RotateCcw />기본값 복원
        </button>
        <button onClick={onClose}>취소</button>
        <button className="primary" disabled={!canSave} onClick={save}>저장</button>
      </footer>
    </dialog>
  )
}
