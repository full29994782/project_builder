# Project Builder

React + Vite + TypeScript 편집기와 FastAPI 상태 확인 API를 로컬에서 실행하는 초기 프로젝트입니다. 홈 화면을 사용자와 관리자 시점으로 전환해 볼 수 있습니다. 실행에 PostgreSQL, `.env`, API 키가 필요하지 않습니다.

## Windows에서 실행

저장소 루트에서 PowerShell을 엽니다. 아래 명령은 **Node.js 22.22.0, pnpm 11.5.0, Python 3.12.6**에서 확인했습니다. Node.js 22.13 이상과 Python 3.12를 권장합니다. 프론트엔드 패키지 관리자는 `frontend/package.json`의 `packageManager`에 지정한 pnpm을 사용합니다. 기본 `python` 버전이나 PowerShell 실행 정책을 바꾸지 않고 `py` 런처와 가상환경의 실행 파일을 사용합니다.

### 최초 설치 또는 의존성 복원

이 작업 폴더에 `frontend\node_modules`와 `backend\.venv`가 이미 준비돼 있으면 **서버 실행**으로 이동합니다. 새 환경에서는 다음 명령을 실행합니다.

```powershell
node --version
pnpm.cmd --dir frontend --version
py -3.12 --version
pnpm.cmd --dir frontend install --frozen-lockfile
py -3.12 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

프론트엔드는 `frontend/pnpm-lock.yaml`, 백엔드는 직접·간접 의존성의 버전을 고정한 `requirements.txt`로 복원합니다. 백엔드 직접 의존성의 범위는 `backend/requirements.in`에서 관리합니다. 변경할 때는 깨끗한 가상환경에 `requirements.in`을 설치하고 `python -m pip freeze` 결과로 `requirements.txt`를 갱신한 뒤 다시 검증합니다.

### 환경변수 설정 (선택)

**기본 포트로 편집기와 API를 실행할 때는 이 단계를 건너뜁니다.** 설정을 바꿀 때만 저장소 루트에서 필요한 줄을 실행하세요. 기존 파일은 그대로 둡니다.

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (-not (Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
```

| 예시 파일 | 설정 시점과 기본 동작 |
| --- | --- |
| [backend/.env.example](backend/.env.example) | 온라인 Alembic을 실행할 때만 `backend/.env`에 [개발 DB](docs/DATABASE.md)용 `DATABASE_URL`을 입력합니다. 셸 값이 우선합니다. `OPENAI_API_KEY`는 향후 AI 기능용으로 비워 둡니다. |
| [frontend/.env.example](frontend/.env.example) | FastAPI 주소를 바꿀 때만 `frontend/.env`에 `VITE_API_PROXY_TARGET`을 설정합니다. 생략하거나 비우면 `http://127.0.0.1:8000`을 사용합니다. |

루트에 `.env`를 만들 필요가 없습니다. Git에는 두 예시 파일만 포함합니다. `VITE_` 값은 브라우저에 노출될 수 있으므로 DB 접속 정보와 비밀 키는 백엔드에서만 관리하세요.

### 서버 실행

서로 다른 PowerShell 창 두 개를 각각 저장소 루트에서 엽니다.

**창 1 · 백엔드**

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**창 2 · 프론트엔드**

```powershell
pnpm.cmd --dir frontend dev
```

[편집기 열기](http://127.0.0.1:5173/) · [API 상태 확인](http://127.0.0.1:8000/health)

두 서버 모두 로컬에서만 수신합니다. 포트가 사용 중이면 해당 프로세스를 먼저 확인하세요. 프론트 포트는 자동 변경되지 않습니다. 백엔드를 `--port 8001`로 실행한다면 `frontend/.env`에 `VITE_API_PROXY_TARGET=http://127.0.0.1:8001`을 지정한 뒤 Vite를 다시 시작합니다. 종료할 때는 각 창에서 **Ctrl+C**를 누릅니다.

## 편집기 사용

```mermaid
flowchart TD
    select["홈 또는 레이어 선택"] --> edit["문구·표시 옵션 수정"]
    edit --> stage["가운데 화면에 즉시 반영"]
    stage --> view["역할·화면 크기 전환"]
    view -->|미리보기| preview["전체 폭으로 홈 확인"]
    preview -->|편집기로| select
```

- **왼쪽 페이지와 레이어**에서 홈, 상단바, 사이드바, 본문을 선택하면 오른쪽의 속성이 바뀝니다. 페이지 이름과 인사말을 수정하거나 프로필, 인사말, 빈 화면 안내를 켜고 끌 수 있습니다.
- **가운데 미리보기**에서 사용자와 관리자를 전환합니다. 사용자 배경은 밝은 회색, 관리자 배경은 네이비 `#14185A`입니다. 상단바는 56px이고 사이드바는 220px에서 72px로 접힙니다. 브라우저 폭이 1024px 미만이거나 모바일 보기를 선택하면 메뉴가 드로어로 열립니다. 작은 화면에서는 편집기 양쪽 패널도 도구 모음의 버튼으로 엽니다.
- **미리보기** 버튼은 편집 패널을 숨겨 브라우저 폭으로 홈을 보여 줍니다. **편집기로**를 누르면 작업을 이어 갑니다.
- **하단 요구사항**에서는 문장을 입력한 다음 Enter 또는 추가 버튼으로 임시 목록을 만들고 개별 항목을 삭제할 수 있습니다.
- 왼쪽 하단의 API 상태는 최초 로드와 새로 고침 버튼을 누를 때 확인합니다. API가 꺼져 있어도 화면 편집은 가능합니다.

**현재 범위**는 홈 한 페이지의 편집과 미리보기입니다. 역할 전환은 화면 예시입니다. 편집 내용과 요구사항은 탭의 메모리에만 남으며 새로고침하면 사라집니다.

**향후 기능**인 페이지 추가, 영구 저장, 로그인·권한 판정, AI 자동 생성, 배포는 아직 구현하지 않았습니다.

## 개발 서버 연결

편집기가 API 상태를 확인할 때 Vite 개발 서버는 `/api` 경로를 그대로 FastAPI에 전달합니다. 아래는 기본 포트에서의 요청과 응답입니다.

```mermaid
sequenceDiagram
    participant UI as React 편집기
    participant Vite as Vite 프록시 (5173)
    participant API as FastAPI (8000)
    UI->>Vite: GET /api/health
    Vite->>API: GET /api/health
    API-->>Vite: 200 OK (status=ok)
    Vite-->>UI: 200 OK (status=ok)
    Note over UI: API 연결됨 표시
```

편집 내용과 요구사항은 전송하지 않습니다. 상태 확인 API는 DB나 외부 AI 서비스를 호출하지 않습니다. 빌드한 정적 파일에는 개발 서버 프록시가 포함되지 않습니다.

## 검증

두 서버를 실행한 상태에서 저장소 루트의 세 번째 PowerShell 창을 사용합니다.

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
Invoke-RestMethod http://127.0.0.1:8000/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/health
```

세 요청 모두 HTTP 200과 `{"status":"ok"}`를 반환해야 합니다. PowerShell은 `status` 열에 `ok`를 표시합니다. 이 응답은 API 프로세스의 상태만 확인합니다. 직접 호출은 성공하고 프록시만 실패한다면 Vite의 개발 서버 포트와 프록시 설정을 확인하세요.

아래 검사는 서버를 꺼도 실행할 수 있습니다.

```powershell
pnpm.cmd --dir frontend lint
pnpm.cmd --dir frontend build
Set-Location backend
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m alembic heads
.\.venv\Scripts\python.exe -m alembic upgrade head --sql
.\.venv\Scripts\python.exe -m alembic downgrade 0001:base --sql
```

빌드는 TypeScript 검사 후 `frontend/dist`를 생성합니다. Alembic의 `--sql` 명령은 DB 없이 SQL만 출력합니다. 화면은 브라우저 폭 1024px와 1023px에서 사이드바와 드로어 전환을 확인하고, 모바일 폭에서 역할 전환과 요구사항 추가·삭제를 확인합니다.

## 프로젝트 구조

| 경로 | 용도 |
| --- | --- |
| `frontend/src/App.tsx`, `Panels.tsx` | 편집기 배치, 속성, 요구사항 |
| `frontend/src/HomePreview.tsx`, `preview.css` | 역할별 홈과 반응형 메뉴 |
| `backend/app/main.py` | FastAPI 상태 확인 경로 |
| `backend/app/models.py`, `backend/migrations/` | SQLAlchemy 모델과 Alembic 스키마 이력 |
| [docs/DATABASE.md](docs/DATABASE.md) | PostgreSQL 준비, 변경, 롤백 절차 |

로컬 Git 브랜치는 `main`, 설정된 `origin`은 `https://github.com/full29994782/project_builder.git`입니다. `git config --local --get remote.origin.url`로 로컬 설정만 확인할 수 있습니다. 실제 원격 저장소의 상태와 접근 권한은 확인하지 않았습니다.
