# Project Builder

홈을 사용자와 관리자 시점으로 편집한 다음 [프로젝트 생성](#독립-프로젝트-생성)으로 독립 실행 폴더를 만듭니다. React·Vite·TypeScript 편집기와 FastAPI는 로컬에서 실행됩니다. 편집기 실행에는 PostgreSQL, 환경 파일, AI 키가 필요하지 않습니다.

## Windows에서 실행

**Python 3.12, Node.js, pnpm 11.5.0**을 준비하세요. [Node.js 지원 범위](frontend/package.json)는 `^22.13.0 || >=24`입니다. 22.x에서는 22.13.0 이상을 사용하고, 23.x는 지원하지 않습니다. 24 이상도 사용할 수 있습니다. `backend\.venv`와 `frontend\node_modules`가 이미 있으면 [서버 실행](#서버-실행)으로 이동하세요.

### 최초 설치 또는 의존성 복원

`backend`와 `frontend`가 보이는 **저장소 루트**에서 Windows PowerShell을 열고 아래 다섯 줄을 순서대로 실행하세요. `python --version`이 실행되지 않거나 3.12가 아니면 두 번째 줄만 `py -3.12 -m venv .venv`로 바꾸세요.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
cd ..\frontend
pnpm install
```

설치가 끝나면 현재 폴더는 `frontend`입니다. 이 창에서 저장소 루트로 돌아가려면 `cd ..`를 실행하세요.

PowerShell에서 `pnpm.ps1` 실행이 차단되면 `pnpm` 대신 `pnpm.cmd`를 사용하세요.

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

**개발 DB를 설정한 경우에만** [DB 적용 절차](docs/DATABASE.md#추후-개발-db에-처음-적용할-때)에 따라 `backend`에서 `.\.venv\Scripts\python -m alembic upgrade head`를 실행합니다. 이 명령은 실제 DB 스키마를 변경합니다. 기본 설치와 서버 실행에서는 건너뛰세요.

### 서버 실행

PowerShell 창 두 개를 **각각 저장소 루트에서** 열고 아래 명령을 실행하세요. 서버를 사용하는 동안 두 창을 열어 두세요.

**창 1 · 백엔드**

```powershell
cd backend
.\.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**창 2 · 프론트엔드**

```powershell
cd frontend
pnpm dev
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
- **가운데 미리보기**에서 사용자와 관리자를 전환합니다. 사용자 배경은 밝은 회색, 관리자 배경은 네이비 `#14185A`입니다. 상단바는 56px이고 사이드바는 220px에서 72px로 접힙니다. 브라우저 폭이 1024px 미만이면 홈 메뉴와 양쪽 편집 패널을 버튼으로 엽니다. 편집 중 **모바일**을 선택하면 넓은 화면에서도 홈 메뉴가 드로어로 열립니다.
- **미리보기** 버튼을 누르면 편집 패널이 숨겨지고 홈이 브라우저 전체 폭으로 표시됩니다. 모바일 선택은 편집 중에만 적용됩니다. 전체 폭에서는 브라우저 폭이 1024px 이상이면 고정 메뉴, 1024px 미만이면 드로어가 표시됩니다. **편집기로**를 누르면 이전 화면 크기 선택과 편집 내용이 유지됩니다.
- **하단 요구사항**에서는 문장을 입력한 다음 Enter 또는 추가 버튼으로 임시 목록을 만들고 개별 항목을 삭제할 수 있습니다.
- 왼쪽 하단의 API 상태는 최초 로드와 새로 고침 버튼을 누를 때 확인합니다. API가 꺼져 있어도 화면 편집은 가능합니다.

**현재 편집 범위**는 홈 한 페이지입니다. 두 역할이 설정을 공유합니다. 편집 상태와 임시 요구사항은 새로고침하면 초기화됩니다. 이미 생성된 프로젝트 폴더는 유지됩니다.

**향후 기능**인 페이지 추가, 영구 저장, 로그인·권한 판정, AI 자동 생성, 배포는 아직 구현하지 않았습니다.

## 독립 프로젝트 생성

[두 서버](#서버-실행)를 실행하고 편집기에서 홈을 확인한 뒤 상단 **프로젝트 생성**을 누릅니다. 전체 폭 미리보기에서는 **편집기로** 돌아오세요. 생성에는 로컬 FastAPI가 필요합니다. 외부 AI를 호출하지 않습니다.

1. **기본 정보**에서 프로젝트명과 선택 사항인 설명을 입력합니다. **찾기**로 부모 폴더를 선택하거나 기존 로컬 폴더의 절대 경로를 입력하세요. 선택을 취소하면 이전 경로가 남습니다. 폴더명과 DB명은 자동 추천되며 각각 고칠 수 있습니다. 최종 경로는 Builder 저장소 밖의 새 폴더여야 합니다. 같은 이름의 파일이나 빈 폴더가 있어도 덮어쓰지 않습니다.
2. **구성 및 설치**에서 프론트엔드와 백엔드 중 하나 이상을 선택합니다. 둘 다 기본 선택이며 포트는 각각 `5174`와 `8001`입니다. 프론트엔드에는 사용자 `/`와 관리자 `/admin` 중 하나 이상을 포함하세요. 두 서버의 포트는 달라야 합니다.
3. **PostgreSQL** 기본값은 `localhost:5432`, 사용자 `postgres`입니다. DB명은 영문 소문자·숫자·밑줄 1~63자이며 숫자로 시작할 수 없습니다. **연결 테스트**와 **DB 중복 확인**으로 확인하세요. DB 생성을 선택하면 다음 단계 전에 중복을 확인합니다. 기존 DB는 사용하지 않습니다. **DB 생성**을 끄거나 백엔드를 빼면 DB 연결과 Alembic 적용을 모두 건너뜁니다.
4. **설치 옵션**에서 로컬 `.env` 생성과 의존성 설치는 기본 선택이고 Git 초기화는 선택 사항입니다. 설치를 선택하면 패키지 다운로드가 필요할 수 있습니다. DB 생성과 Alembic도 기본 선택입니다. DB 없이 파일만 준비하려면 DB 생성과 의존성 설치를 끄세요. 새 폴더에는 항상 문서 7개와 선택한 구성의 `.env.example`이 포함됩니다.
5. **최종 확인**에서 경로, 화면 설정, 포트, DB 및 설치 옵션을 검토하고 **생성 시작**을 누릅니다. **이전**으로 돌아가 수정할 수 있습니다. 비밀번호는 마스킹되며 Builder가 브라우저 저장소에 보관하지 않습니다. **로컬 `.env` 생성을 켜면 새 프로젝트의 `backend/.env`에 접속 정보가 기록됩니다.** 필요 없으면 끄세요. 비밀번호를 프로젝트명이나 설명에 적지 마세요.
6. **생성 결과**에는 서버가 보낸 단계별 상태가 표시됩니다. 현재 15단계이며 건너뛴 단계도 처리 개수에 포함됩니다. 창을 닫아도 작업은 계속됩니다. **같은 탭에서 프로젝트 생성**을 다시 누르면 진행 상황이나 마지막 결과를 확인할 수 있습니다. 조회만 끊긴 경우 **진행 다시 확인**을 누르세요.
7. 실패 사유를 해결한 뒤 **재시도**를 누르면 처음 제출한 화면과 옵션으로 실패한 단계부터 이어갑니다. 창을 닫으면 비밀번호가 지워지므로 처음 입력했다면 다시 입력하세요. 작업이 끝난 뒤 다른 프로젝트를 만들거나 이름 충돌을 해결하려면 **새 프로젝트 생성**을 누릅니다. 탭을 새로고침하면 이전 작업을 다시 열 수 없고, API를 재시작하면 서버의 작업 이력이 사라집니다.

### 생성한 앱 실행

생성 결과에 표시된 위치에서 PowerShell 창을 구성별로 열어 실행합니다. 다음은 기본 설치와 기본 포트를 사용한 경우입니다. 의존성 설치를 생략했다면 생성된 `README.md`나 결과 화면의 설치 명령을 먼저 실행하세요.

```powershell
# 창 1 · 생성한 프로젝트 루트
pnpm.cmd --dir frontend dev
```

```powershell
# 창 2 · 생성한 프로젝트 루트
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

선택한 구성만 실행합니다. [사용자 홈](http://127.0.0.1:5174/)과 [관리자 홈](http://127.0.0.1:5174/admin)은 별도 경로입니다. 관리자만 포함하면 `/`에서 `/admin`으로 이동합니다. 경로 구분은 권한을 검사하지 않습니다. 생성된 프론트엔드는 `src/generated.json`의 프로젝트명·역할 선택·홈 설정으로 실행되며 편집기, 요구사항, AI 기능을 포함하지 않습니다.

생성 폴더의 기본 문서는 `README.md`, `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `PLAN.md`, `docs/DATABASE.md`, `docs/BACKEND_VERIFICATION.md`입니다. [프로젝트 생성 API 보고서](backend/PROJECT_GENERATOR_REPORT.md)에서 요청·응답과 재시도 조건을 확인할 수 있습니다.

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

일반 편집과 상태 확인에서는 홈 설정이나 요구사항을 전송하지 않습니다. 프로젝트 생성 창의 설정 검사와 생성 요청에는 홈 설정이 포함됩니다. DB 접속 비밀번호는 DB 확인, 생성, 재시도에만 사용합니다. 프록시 대상은 신뢰하는 로컬 FastAPI 주소로 두세요. 빌드한 정적 파일에는 개발 서버 프록시가 포함되지 않습니다.

## 검증

두 서버를 실행한 상태에서 저장소 루트의 세 번째 PowerShell 창을 사용합니다.

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
Invoke-RestMethod http://127.0.0.1:8000/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/health
```

세 요청 모두 HTTP 200과 `{"status":"ok"}`를 반환해야 합니다. PowerShell은 `status` 열에 `ok`를 표시합니다. 이 응답은 API 프로세스의 상태만 확인합니다. 직접 호출은 성공하고 프록시만 실패한다면 Vite의 개발 서버 포트와 프록시 설정을 확인하세요.

아래 검사는 서버를 꺼도 실행할 수 있습니다. 저장소 루트에서 시작하며 마지막 명령을 마치면 `backend`에 있습니다.

```powershell
pnpm.cmd --dir frontend lint
pnpm.cmd --dir frontend build
node --experimental-strip-types --test frontend/tests/projects.test.mjs
Set-Location backend
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m alembic heads
.\.venv\Scripts\python.exe -m alembic upgrade head --sql
.\.venv\Scripts\python.exe -m alembic downgrade 0001:base --sql
```

빌드는 TypeScript 검사 후 `frontend/dist`를 생성합니다. Alembic의 `--sql` 명령은 DB 없이 SQL만 출력합니다. 화면은 브라우저 폭 1024px와 1023px에서 사이드바와 드로어 전환을 확인하고, 모바일 폭에서 역할 전환과 요구사항 추가·삭제를 확인합니다.

### 의존성 관리

최초 설치의 `pnpm install`은 의존성 선언이 달라지면 잠금 파일을 갱신할 수 있습니다. 잠금 파일을 바꾸지 않고 일치 여부를 검증할 때만 저장소 루트에서 `pnpm.cmd --dir frontend install --frozen-lockfile`을 실행하세요. 선언과 잠금 파일이 다르면 설치가 중단됩니다.

프론트엔드는 `frontend/pnpm-lock.yaml`, 백엔드는 직접·간접 의존성의 버전을 고정한 `backend/requirements.txt`로 복원합니다. 백엔드 직접 의존성의 범위는 `backend/requirements.in`에서 관리합니다. 변경할 때는 깨끗한 가상환경에 `requirements.in`을 설치하고 `python -m pip freeze` 결과로 `requirements.txt`를 갱신한 뒤 다시 검증합니다.

## 프로젝트 구조

| 경로 | 용도 |
| --- | --- |
| `frontend/src/App.tsx`, `Panels.tsx` | 편집기 배치, 속성, 요구사항 |
| `frontend/src/HomePreview.tsx`, `preview.css` | 역할별 홈과 반응형 메뉴 |
| [ProjectDialog.tsx](frontend/src/ProjectDialog.tsx), [projects.ts](frontend/src/projects.ts) | 프로젝트 생성 입력, 검증, 진행 조회, 재시도 |
| [backend/app/main.py](backend/app/main.py), [api/projects.py](backend/app/api/projects.py) | FastAPI 상태 확인과 로컬 생성 API |
| [backend/app/services/](backend/app/services/) | 폴더와 템플릿 처리, 새 DB 생성, 설치와 검증 |
| [skeleton/](skeleton/) | 생성 프로젝트용 문서, 프론트엔드와 백엔드 원본 |
| `backend/app/models.py`, `backend/alembic/` | SQLAlchemy 모델과 Alembic 스키마 이력 |
| [docs/DATABASE.md](docs/DATABASE.md) | PostgreSQL 준비, 변경, 롤백 절차 |

로컬 Git 브랜치는 `main`, 설정된 `origin`은 `https://github.com/full29994782/project_builder.git`입니다. `git config --local --get remote.origin.url`로 로컬 설정만 확인할 수 있습니다. 실제 원격 저장소의 상태와 접근 권한은 확인하지 않았습니다.
