# Project Builder 개발 지침

Project Builder의 목표는 한 프로젝트에서 사용자 홈과 관리자 홈을 만들고 필요한 메뉴와 기능만 추가하는 것이다. 개발자는 요청한 범위를 현재 구현과 대조하고, 변경 전후의 동작을 검증한 뒤 결과를 한국어로 보고한다.

## 현재 기능과 계획

- **현재 편집 범위**는 사용자와 관리자 각각의 홈, 메뉴, 페이지와 본문 블록이다. 역할마다 설정·선택 페이지·대화·초안을 분리한다. 페이지와 레이어를 선택해 제목·메뉴 이름·홈 인사말·표시 옵션·사이드바 접힘을 직접 편집하고, 모바일 보기와 전체 폭 미리보기로 확인한다. 역할 경로는 읽기 전용이다.
- **관리자 화면 수정**이 역할 미리보기 요청이면 `editor.ts`의 `roles.admin`과 `HomePreview.tsx`의 `data-role`을 확인한다. [현재 색상표](DESIGN.md#현재-색상표)에서는 관리자 홈 본문이 네이비이고 편집기는 밝은 색으로 고정된다. 두 홈 본문에 공통 라이트·다크 테마를 쓰는 것은 [목표 색상표](DESIGN.md#목표-색상표)의 설계안이다. 독립 `/admin` 경로는 생성된 앱에만 있다. 역할 전환은 로그인·권한 판정과 구분한다.
- **[AI 대화](README.md#ai-대화)**는 우측 기본 탭이다. Enter·전송으로 현재 역할과 모든 페이지, 현재 요청과 직전 요청·결과 요약만 보낸다. 입력 중과 한글 조합 중에는 호출하지 않고 Shift+Enter는 줄바꿈이다. 유효한 결과를 한 번에 적용하고 마지막 요청을 묶어서 되돌린다. 실패·취소·대상 변경 시 화면을 덮어쓰거나 초안을 지우지 않는다. 새로고침하면 편집 상태와 대화는 초기화된다.
- **[독립 프로젝트 생성](README.md#독립-프로젝트-생성)**은 선택 역할의 화면과 생성 옵션을 로컬 FastAPI로 전송한다. [skeleton/](skeleton/)을 사용해 새 폴더에 선택한 구성과 문서를 만든다. 사용자 `/`와 관리자 `/admin`은 기본 선택이며 관리자 옵션에는 `/login`도 포함된다. 편집기, 대화와 AI 호출은 포함하지 않는다.
- **[생성 앱의 관리자 인증](README.md#생성한-앱의-관리자-첫-로그인)**에는 생성 앱 전용 DB의 리비전 `0002`와 서버 서명 키가 필요하다. 초기 비밀번호 변경 후 재로그인해야 한다. 인증 API나 DB가 없을 때도 관리자 홈을 열지 않는다. 비밀번호를 자동 입력하거나 토큰을 영구 저장하지 않는다.
- **현재 백엔드**는 FastAPI의 `GET /health`와 `GET /api/health`로 프로세스 상태를 확인한다. `users` 초기 리비전 `0001`은 오프라인 SQL을 생성할 수 있다. 생성할 프로젝트 전용 PostgreSQL 연결·DB 생성·Alembic 적용은 [생성 API](backend/PROJECT_GENERATOR_REPORT.md)에서 선택한 경우에만 수행한다.
- **향후 계획**은 프로젝트 저장·복원, 메뉴와 샘플 데이터 CRUD, 페이지·블록 편집, 프롬프트 복사와 결과 검토, 파일 내보내기 순이다. 각 단계의 검수 조건은 [구현 계획](PLAN.md)에 있다. 외부 AI API 자동 호출과 서버 저장은 후속 검토 대상이다.

## 작업 시작과 범위

1. 저장소 루트에서 `git status --short --branch`로 브랜치와 기존 수정·삭제·미추적 파일을 확인한다. 대상 파일에 기존 작업이 있으면 먼저 내용을 읽고 요청 부분만 바꾼다. 사용자 변경을 되돌리거나 정리하지 않는다. 커밋과 푸시는 요청받은 경우에만 한다.
2. `PLAN.md`의 현재 구현과 해당 단계 검수 조건을 관련 소스와 대조한다. 미완료 항목은 요청 범위에 들어올 때만 구현한다. 구조를 바꾸려면 [구조 변경 전 보고](#구조-변경-전-보고)를 먼저 한다.
3. 동작을 바꾸기 전에 실패하는 검사나 **입력·조작 → 실제 결과 → 기대 결과**로 문제를 재현한다. 수정 후 같은 조건으로 반복한다. 여러 영역을 바꾸면 아래 표에서 해당하는 검사를 함께 실행한다.

## 변경 위치와 검사 선택

프론트엔드 코드는 `frontend/src/`에 있다. [main.tsx](frontend/src/main.tsx)가 편집기를 시작하고 [App.tsx](frontend/src/App.tsx)가 상태를 관리한다. 백엔드 앱과 테스트는 각각 `backend/app/`, `backend/tests/`에 있다.

| 작업 | 먼저 확인할 파일과 호출 흐름 | 변경 후 검사 |
| --- | --- | --- |
| 역할·레이어·모바일·전체 폭 미리보기 | `App.tsx`의 `role`, `section`, `phone`, `preview`, `panel`과 [styles.css](frontend/src/styles.css)의 배치·미디어 쿼리 | [프론트엔드 검사](#프론트엔드-검사)와 선택·설정 유지 |
| 속성·기본값·홈 표시 | [editor.ts](frontend/src/editor.ts)의 `sections`·`roles`·`initialSettings` → [Panels.tsx](frontend/src/Panels.tsx)의 `Pages`·`Properties` → [HomePreview.tsx](frontend/src/HomePreview.tsx). 패널은 [panels.css](frontend/src/panels.css), 홈은 [preview.css](frontend/src/preview.css) | 프론트엔드 검사와 두 역할의 속성·표시 비교 |
| 대화·드로어 | `AiDialog.tsx`의 `AiChat`과 `App.tsx`의 `sessions`가 입력과 대화를 관리한다. `App`의 편집 패널과 `HomePreview`의 메뉴는 [useDrawerFocus.ts](frontend/src/useDrawerFocus.ts)를 공유한다 | 프론트엔드 검사와 [입력 및 초점 확인](#편집과-드로어-검수) |
| AI 대화 | [AiDialog.tsx](frontend/src/AiDialog.tsx) → [ai.ts](frontend/src/ai.ts) → [api/ai.py](backend/app/api/ai.py) → [services/ai.py](backend/app/services/ai.py) | 모의 API로 [즉시 적용·후속 수정·오류·되돌리기](DESIGN.md#ai-대화-검수), 프론트엔드와 백엔드 검사 |
| 프로젝트 생성 | [ProjectDialog.tsx](frontend/src/ProjectDialog.tsx) → [projects.ts](frontend/src/projects.ts) → [api/projects.py](backend/app/api/projects.py) → [services/project_generator.py](backend/app/services/project_generator.py) | 변경한 쪽의 검사와 [생성 검수](#독립-프로젝트-생성-검수) |
| 생성 화면과 템플릿 | [template_renderer.py](backend/app/services/template_renderer.py)의 `save_screen` → [generated.json](skeleton/frontend/src/generated.json) → [App.tsx](skeleton/frontend/src/App.tsx) | 임시 독립 폴더에서 설치와 빌드 후 선택한 경로와 메뉴 확인 |
| 생성 앱 인증 | [AdminAccess.tsx](skeleton/frontend/src/AdminAccess.tsx) → [auth.ts](skeleton/frontend/src/auth.ts) → [auth.py](skeleton/backend/app/auth.py) | [모의 요청 검사](frontend/tests/auth.test.mjs)와 [생성 검수](#독립-프로젝트-생성-검수), 생성 앱 백엔드 변경 시 해당 앱의 테스트 |
| API 상태·프록시 | `Panels.tsx`의 `ApiStatus` → [vite.config.ts](frontend/vite.config.ts)의 `server.proxy` → [backend/app/main.py](backend/app/main.py)의 `health` | 화면·Vite 변경은 프론트엔드 검사, 요청·응답·전달 방식 변경은 [개발 서버 연동](#개발-서버-연동)도 확인 |
| FastAPI·의존성 | `backend/app/main.py`와 [backend/tests/test_health.py](backend/tests/test_health.py), [requirements.in](backend/requirements.in)과 [requirements.txt](backend/requirements.txt) | [백엔드 검사](#백엔드-검사). 상태 확인 계약 변경 시 개발 서버 연동도 확인 |
| 모델·리비전·Alembic 설정 | [backend/app/models.py](backend/app/models.py)의 `Base.metadata`, [alembic.ini](backend/alembic.ini)의 `script_location`, [alembic/env.py](backend/alembic/env.py)의 실행 분기와 [versions/](backend/alembic/versions/) | 백엔드 검사와 [오프라인 SQL 검사](#오프라인-sql-검사) |
| 문서·계획 | 설치·실행은 [README.md](README.md), 화면은 [DESIGN.md](DESIGN.md), 단계는 [PLAN.md](PLAN.md), DB 절차는 [docs/DATABASE.md](docs/DATABASE.md), 과거 결과는 [docs/BACKEND_VERIFICATION.md](docs/BACKEND_VERIFICATION.md) | [문서와 변경 범위](#문서와-변경-범위) |

## 구조 변경 전 보고

폴더 이동·계층 분리·라우팅 규칙 변경 전에는 **IPOM의 실제 디렉터리와 호출부를 읽고 차이를 한국어로 보고한다.** IPOM의 프론트엔드는 `frontend/src/{pages,components,api,hooks}`와 `frontend/src/App.tsx`, 백엔드는 `backend/app/api/v1/router.py`와 `backend/app/services/`·`backend/app/schemas/`를 대조한다. 경로를 확인할 수 없으면 그 한계를 밝히고 추정한 구조로 옮기지 않는다.

현재 경로, IPOM과의 차이, 제안 경로, 바뀌는 호출부와 화면, 유지할 동작을 구분한다. 아래는 라우터 분리 제안의 예시다.

> 현재 `backend/app/main.py`에 상태 확인 함수가 있습니다. IPOM은 `backend/app/api/v1/router.py`에서 라우터를 조합합니다. `backend/app/api/health.py`로 분리하면 앱의 `import` 구문과 라우터 등록이 바뀝니다. 기존 `/health`와 `/api/health`를 유지하고 IPOM의 `/api/v1` 접두어는 적용하지 않습니다. 화면과 DB 동작은 그대로입니다.

승인된 범위 안에서 구조 변경과 기능 변경을 구분한다. IPOM의 작업 지침은 비교 자료로만 쓰고 공통 구조와 동작 원칙만 참고한다. 업무 기능·실제 데이터·계정·비밀값·개인 경로를 코드·문서·샘플·출력물에 옮기지 않는다.

## 실행 환경과 설정

모든 명령은 Windows PowerShell 기준이다. 이미 준비된 `frontend/node_modules`와 `backend/.venv`는 그대로 사용한다. 루트에서 버전을 확인한다. 가상환경이 없으면 마지막 줄 대신 `py -3.12 --version`을 실행한다.

```powershell
node --version
pnpm.cmd --dir frontend --version
.\backend\.venv\Scripts\python.exe --version
```

- React 19·TypeScript·Vite 편집기는 [package.json](frontend/package.json)에 지정된 Node.js `^22.13.0 || >=24`와 pnpm 11.5.0을 쓴다. Node.js 23은 지원하지 않는다. 복원 실패 시 버전과 의존성 선언을 [pnpm-lock.yaml](frontend/pnpm-lock.yaml)과 대조한다. 다른 패키지 관리자로 바꾸거나 잠금 파일을 삭제하지 않는다.
- 백엔드는 Python 3.12 가상환경의 실행 파일을 쓴다. 직접 의존성 변경 시 `backend/requirements.in`의 범위를 수정하고 깨끗한 가상환경에 설치한다. 그 환경에서 실행한 `python -m pip freeze` 결과로 `backend/requirements.txt`를 갱신하고 다시 검증한다.

[최초 설치 또는 의존성 복원](README.md#최초-설치-또는-의존성-복원) 시 루트에서 필요한 줄만 실행한다. 기존 가상환경이 있으면 생성 단계는 건너뛴다.

```powershell
cd frontend
pnpm install
cd ..
py -3.12 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

잠금 파일과 의존성 선언이 일치하는지 별도로 검증할 때만 루트에서 `pnpm.cmd --dir frontend install --frozen-lockfile`을 실행한다.

**기본 실행·검사·오프라인 SQL 생성에는 DB, 실제 환경 파일, API 키가 필요 없다.** 앱 시작과 상태 확인에서 DB 연결·테이블 생성·외부 AI 호출을 하지 않는다. 설정 형식은 각 구성의 `.env.example`에서만 확인한다. 실제 `.env` 파일을 열거나 덮어쓰지 않는다. 비밀값은 Git·코드·문서·로그·프론트엔드에 남기지 않는다.

- [frontend/.env.example](frontend/.env.example)의 `VITE_API_PROXY_TARGET`에는 `/api`를 뺀 FastAPI 주소만 지정한다. 생략하거나 공백이면 `http://127.0.0.1:8000`을 쓴다. 주소 변경 후 Vite를 재시작한다. `VITE_` 값은 브라우저에 공개될 수 있다.
- [backend/.env.example](backend/.env.example)의 `OPENAI_API_KEY` 예시는 비워 둔다. AI 요청 시에만 서버가 키와 `OPENAI_MODEL`을 사용한다. `DATABASE_URL`은 온라인 Alembic에서만 읽고 셸 값이 우선한다. PostgreSQL 생성·접속, 실제 DB와 비교하는 리비전 자동 생성, 온라인 적용·롤백은 별도 요청이 있을 때만 [DB 안내](docs/DATABASE.md)를 따라 진행한다.

## 프론트엔드 검사

루트에서 다음 검사를 실행한다. 개발 서버가 필요 없다.

```powershell
pnpm.cmd --dir frontend lint
pnpm.cmd --dir frontend build
node --experimental-strip-types --test frontend/tests/projects.test.mjs
node --experimental-strip-types --test frontend/tests/ai.test.mjs
node --experimental-strip-types --test frontend/tests/auth.test.mjs
```

`lint`는 경고·오류 0건, `build`는 `tsc --noEmit`과 Vite 빌드가 모두 성공하고 `frontend/dist`가 생성되면 통과다. [Node 테스트](frontend/tests/projects.test.mjs)는 화면 설정 경계, 자동 추천과 경로, API 오류·비밀번호 보호를 확인한다. 실패하면 첫 오류가 발생한 단계의 소스나 설정을 수정한 뒤 같은 검사를 다시 실행한다.

### 독립 프로젝트 생성 검수

1. [프로젝트 생성 창](DESIGN.md#프로젝트-생성-창)을 열고 추천 이름을 각각 수정한 뒤 프로젝트명을 바꿔 직접 입력한 이름이 유지되는지 확인한다. 폴더 선택 취소, 중복 경로와 DB명, 포트 충돌, 구성·역할 미선택도 확인한다.
2. 프론트엔드를 제외하면 두 역할을 끈다. 백엔드나 DB 생성을 제외하면 DB 확인과 마이그레이션을 생략한다. DB 생성 선택 시에는 모의 응답으로 연결·중복 확인을 검사한다. 비밀번호는 저장소, URL, 화면 요약, 오류나 생성된 프론트엔드에 노출하지 않는다.
3. 생성과 재시도는 HTTP 202 접수 후 진행 응답으로 결과를 판단한다. 단계 이름·순서와 개수는 응답 배열을 따르고 `skipped`를 처리한 단계로 센다. 조회 오류 재확인과 실패 단계 재시도, 같은 설정 유지, 완료 후 실행 안내를 확인한다.
4. 독립 프론트엔드는 포트가 치환된 임시 폴더의 `frontend`에서 `pnpm.cmd install --frozen-lockfile`, `pnpm.cmd lint`, `pnpm.cmd build`를 확인한다. `pnpm.cmd dev`로 선택한 경로에 직접 진입하고 새로고침 후 제목·인사말·표시 옵션·사이드바, 모바일 메뉴와 초점을 대조한다. `src/generated.json`에는 `project_name`, `include_user`, `include_admin`, `screen`과 선택 사항인 `screens`만 넣는다. `screen`은 기존 6필드다. 생성 요청의 `screens`에는 두 역할을 모두 채우고 제외 역할에는 기본 화면을 사용한다. 생성 파일의 `screens`에는 선택한 역할만 남긴다. [편집기](frontend/src/PageContent.tsx)와 [독립 앱](skeleton/frontend/src/PageContent.tsx)의 메뉴·블록 순서와 버튼 동작을 대조한다.
5. [생성 앱의 관리자 인증](DESIGN.md#생성-앱의-관리자-인증)은 모의 API로 로그인 실패, 권한 거절, 초기 비밀번호 변경과 재로그인, 만료, 로그아웃을 확인한다. 미인증 상태의 `/admin`과 새로고침은 `/login`으로 이동한다. 관리자만 포함하면 `/`도 로그인으로 보내고 사용자만 포함하면 `/login`, `/admin`을 제공하지 않는다. 캡처와 로그에는 비밀번호·토큰을 남기지 않는다.

### 편집과 드로어 검수

화면을 바꾸면 [개발 서버](#개발-서버-연동)에서 편집기를 열고 [현재 화면 검수](DESIGN.md#현재-화면-검수)에 따라 확인한다. 아래 폭은 브라우저 기준이다. 홈 메뉴는 `App.tsx`의 `drawer = narrow || (phone && !preview)` 조건에 따라 드로어로 바뀐다.

| 입력·조작 | 기대 결과 | 다를 때 확인할 곳 |
| --- | --- | --- |
| 사용자 홈 이름 수정 → 관리자 전환 → 미리보기 → 사용자 복귀 | 관리자 제목은 독립적이다. 사용자 목록과 상단에 수정한 이름이 남고 별도 메뉴 이름은 유지한다. 홈 이름은 최대 24자이며 공백뿐이면 ‘홈’으로 표시한다 | `sessions[role].screen`과 `manualEdit`, `pageName`을 확인한다 |
| ‘본문’에서 인사말을 50자까지 편집하고 Space로 표시 옵션 전환 → 역할·크기 변경 | 선택 레이어와 설정은 유지되고 역할에 따라 호칭·프로필·배경이 바뀐다. 홈에 편집 패널·대화·API 상태가 섞이지 않는다 | `Properties`의 값과 `HomePreview`의 렌더링을 대조한다. 색상 견본과 `--home-bg`가 사용자 `#F6F8FC`, 관리자 `#14185A`인지 확인한다 |
| 1024px에서 ‘화면에 맞춤’ → ‘모바일’ → ‘미리보기’ → ‘편집기로’ | 처음에는 세 열과 접을 수 있는 고정 메뉴(220px ↔ 72px)가 보인다. 모바일에서는 양 패널을 유지하고 홈 폭만 최대 390px로 줄이며 메뉴를 드로어로 연다. 전체 폭에서는 패널과 폭 제한이 사라지고 고정 메뉴가 보인다. 복귀하면 모바일 선택이 유지된다 | `App.tsx`의 `phone`·`preview`와 `styles.css`의 `.phone`·`.expanded` 규칙을 대조한다 |
| 1023px에서 ‘화면에 맞춤’ → 전체 폭 미리보기 → 편집 복귀 | 양 패널은 도구 모음 버튼으로 연다. 홈 메뉴는 전체 폭에서도 드로어다. 편집 패널을 열고 1024px로 넓히면 열린 패널이 닫힌다 | 홈은 `drawerQuery`와 `drawer`, 패널은 `.workspace[data-panel]`과 미디어 쿼리를 본다. 본문 글자 크기는 `preview.css`의 컨테이너 조건도 확인한다 |
| 우측 대화에서 공백 → 한글 조합 → 여러 줄 입력 → 전송 → 후속 수정 → 되돌리기 | 공백·조합·줄바꿈은 전송하지 않는다. 500자 초과도 한 번 전송하며 성공하면 요약과 결과가 표시된다. 오류 시 초안을 유지하고 역할과 페이지 변경 뒤 늦게 도착한 응답은 버린다 | `AiChat`의 조합 이벤트와 `App`의 `pending`, `requestChat`, `undoTurn`을 확인한다 |

**1023px에서 [두 드로어의 초점](DESIGN.md#드로어-초점)을 각각 검사한다.** 열면 첫 버튼에 초점이 간다. 마지막 활성 요소(`button:enabled, input:enabled, select:enabled, textarea:enabled`)에서 Tab을 누르면 처음으로, 처음에서 Shift+Tab을 누르면 마지막으로 이동해야 한다. Escape·닫기 버튼·배경 클릭으로 닫고 초점이 처음 열었던 버튼으로 돌아오는지 확인한다.

- **편집 패널**을 ‘페이지 목록’으로 열면 ‘페이지 닫기’에 초점이 간다. 이어서 ‘본문’을 선택하면 ‘편집 도구 닫기’로 이동한다. 여기서 Escape를 누르면 **‘페이지 목록’**으로 돌아간다. ‘AI 대화와 속성 열기’로 직접 열었다면 **‘AI 대화와 속성 열기’**로 돌아간다. 다르면 `openDrawer`에서 저장한 `triggerRef`와 `useDrawerFocus`에 전달한 `activeDrawer`를 확인한다. 패널이 열린 동안 `main`에 `inert`가 적용된다.
- **홈 메뉴**는 ‘메뉴 열기’를 누르면 ‘메뉴 닫기’에 초점이 간다. Tab으로 홈에 이동하고 Enter를 누른다. 메뉴가 닫히면서 ‘메뉴 열기’로 돌아와야 한다. 열린 동안 `.home-view`에 `inert`가 적용된다. 두 드로어의 가림막 모두 `tabIndex={-1}`로 Tab 순서에서 제외한다.

## 개발 서버 연동

각 PowerShell 창을 저장소 루트에서 연다. API 없이 화면만 확인할 때는 창 2만 사용한다. 포트가 사용 중이면 점유한 프로세스부터 확인하고 다른 작업의 서버를 종료하지 않는다.

**창 1**에서 `backend`로 이동해 FastAPI를 실행한다.

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**창 2**에서 Vite를 실행하고 [편집기](http://127.0.0.1:5173/)를 연다.

```powershell
pnpm.cmd --dir frontend dev
```

**창 3**에서 기본 포트 기준으로 FastAPI 직접 요청 두 개와 Vite 프록시 요청 한 개를 비교한다.

```powershell
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/health | Select-Object StatusCode, Content
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/api/health | Select-Object StatusCode, Content
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5173/api/health | Select-Object StatusCode, Content
```

세 GET 요청 모두 HTTP 200과 JSON `{"status":"ok"}`를 반환해야 한다. 최초 로드와 ‘API 연결 다시 확인’에서 HTTP 성공과 `status === 'ok'`를 모두 만족하면 ‘연결됨’이 표시된다.

| 증상 | 진단 순서 |
| --- | --- |
| 8000 직접 요청 실패 | Uvicorn을 `backend`에서 실행했는지, 포트가 맞는지, `backend/app/main.py`의 `/health`와 `/api/health`가 모두 등록됐는지 확인한다 |
| 직접 요청은 성공하지만 5173만 실패 | Vite의 `strictPort: true` 때문에 5173이 사용 중이면 자동으로 다른 포트로 옮겨 가지 않는다. `server.proxy`가 `/api` 경로를 보존하는지와 [대상 주소](#실행-환경과-설정)를 확인한다. 정적 빌드에는 개발 프록시가 없다 |
| 앱 테스트는 통과했는데 ‘연결 안 됨’ 표시 | 테스트는 Vite를 통과하지 않으므로 위 세 응답을 비교한다. 모두 200이면 JSON의 `status`와 `ApiStatus`의 요청 취소·재확인 상태를 본다. HTTP 오류, 잘못된 본문, 5초 후 요청 취소는 실패로 표시한다 |

실패 상황은 직접 띄운 API를 Ctrl+C로 종료한 뒤 ‘API 연결 다시 확인’을 눌러 재현한다. ‘연결 안 됨’ 상태에서도 페이지 이름 수정과 초안 작성가 가능해야 한다. 확인 후 직접 시작한 나머지 서버도 각 창에서 Ctrl+C로 종료한다.

## 백엔드 검사

루트에서 시작한다. 이미 `backend`에 있으면 첫 줄을 생략한다. 서버는 필요 없다.

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

- `pip check`는 `No broken requirements found.`가 나오면 통과다. 실패하면 가상환경 실행 파일과 `requirements.txt`의 고정 버전을 대조한다.
- `test_health_routes`에서 두 경로의 HTTP 200과 JSON을 각각 검사한다. [생성 테스트](backend/tests/test_generator.py)는 임시 폴더와 모의 DB를 사용한다. 전체 테스트의 `OK`를 확인한다. 실패하면 해당 경로와 실제 상태 코드·본문을 비교한다. 이 검사는 앱을 직접 호출하므로 프록시는 [개발 서버 연동](#개발-서버-연동)으로 확인한다.

## 오프라인 SQL 검사

실행 위치는 `backend`다. 루트에서는 먼저 `Set-Location backend`를 실행한다. [backend/alembic/](backend/alembic/)은 [리비전 템플릿](backend/alembic/script.py.mako)과 이력이 있는 스크립트 디렉터리다. Alembic을 다시 초기화하지 않는다. 설치된 패키지와 이름이 겹치므로 이 디렉터리에 `__init__.py`를 추가하지 않는다.

```powershell
.\.venv\Scripts\python.exe -m alembic heads
.\.venv\Scripts\python.exe -m alembic history
.\.venv\Scripts\python.exe -m alembic upgrade head --sql
.\.venv\Scripts\python.exe -m alembic downgrade 0001:base --sql
```

[첫 리비전 0001](backend/alembic/versions/0001_create_users.py)을 기준으로 모델과 양방향 SQL을 대조한다.

| 확인 대상 | 통과 기준 | 실패 시 확인 |
| --- | --- | --- |
| `heads`와 `history` | 단일 `0001 (head)`와 `<base> -> 0001` | 이력이 비거나 다르면 `script_location = %(here)s/alembic`, `versions/`, `revision`·`down_revision`을 확인한다 |
| `upgrade head --sql` | `CREATE TABLE users`, 기본 키 `id`, 고유한 `email`(최대 255자), 시간대 포함 `created_at`(기본값 `now()`), `alembic_version`에 `0001` 기록 | `Base.metadata`와 `upgrade()`의 열·제약·기본값을 대조한다 |
| `downgrade 0001:base --sql` | `DROP TABLE users`와 버전 행 삭제 | 출발·도착 리비전과 `downgrade()`를 확인한다. 리비전을 추가했다면 출발 번호와 기대 SQL도 이력에 맞춘다 |

DB 주소를 요구하면 접속을 시도하지 말고 실행 위치, `--sql` 누락 여부, `env.py`의 `run_offline()`과 `run_online()` 분기를 확인한다. 오프라인 SQL 출력만으로 실제 DB 적용이나 데이터 복구 여부를 판단할 수 없다.

## 문서와 변경 범위

- 문서 변경 시 상대 링크를 문서 위치에서 열어 경로의 대소문자와 대상 제목을 확인한다. 잘못된 링크는 올바른 경로로 고치고 대상을 임의로 만들지 않는다. 명령의 시작 위치·옵션·스크립트 이름·기대값은 실제 파일과 대조한다. 디자인 수치는 CSS 변수와 이를 쓰는 선택자·컴포넌트까지 확인한다.
- 과거 검증 기록과 이번 실행 결과를 구분한다. 계획에는 구현과 검증을 모두 마친 항목만 완료로 표시한다.
- 완료 전 루트에서 아래 명령을 실행해 공백 오류와 작업 시작 이후 달라진 경로를 확인한다. 기본 `git diff`에 나오지 않는 미추적 문서는 본문과 줄 끝 공백을 직접 확인한다.

```powershell
git diff --check
git status --short --branch --untracked-files=all
```

## 완료 보고

변경 이유와 파일 경로, 재현 조건, 실행 위치·명령·실제 결과를 한국어로 보고한다. 기존 실패, 이번 변경으로 발생한 실패, 실행하지 못한 검사와 이유를 구분한다. 다음 예시의 경로와 결과는 실제 작업에 맞춰 바꿔 쓴다.

> `frontend/src/AiDialog.tsx`에서 공백뿐인 요청의 전송을 막았습니다. 루트에서 `pnpm.cmd --dir frontend lint`와 `pnpm.cmd --dir frontend build`가 통과했습니다. 1024px와 1023px에서 공백만 입력하고 Enter를 눌러도 요청이 없었습니다. 모바일 실기기는 사용할 수 없어 브라우저 폭을 바꿔 확인했습니다.

> `backend/tests/test_health.py`에서 두 경로의 응답 본문을 검사하도록 수정했습니다. `backend`에서 `.\.venv\Scripts\python.exe -m unittest discover -s tests -v`를 실행해 한 테스트 안의 두 GET 요청이 모두 HTTP 200과 `{"status":"ok"}`를 반환하는 것을 확인했습니다. 5173 포트 충돌로 Vite를 통한 응답과 화면의 연결 표시는 확인하지 못했습니다.
