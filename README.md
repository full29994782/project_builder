# Project Builder

사용자와 관리자 화면을 각각 편집한 다음 [프로젝트 생성](#독립-프로젝트-생성)으로 독립 실행 폴더를 만듭니다. React·Vite·TypeScript 편집기와 FastAPI는 로컬에서 실행됩니다. 편집기 실행에는 PostgreSQL, 환경 파일, AI 키가 필요하지 않습니다.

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
| [backend/.env.example](backend/.env.example) | [AI 대화](#ai-대화)을 사용할 때만 서버에 `OPENAI_API_KEY`를 설정합니다. `OPENAI_MODEL`은 선택 사항입니다. [개발 DB](docs/DATABASE.md)용 `DATABASE_URL`은 온라인 Alembic에서만 사용합니다. 셸 값이 우선합니다. |
| [frontend/.env.example](frontend/.env.example) | FastAPI 주소를 바꿀 때만 `frontend/.env`에 `VITE_API_PROXY_TARGET`을 설정합니다. 생략하거나 비우면 `http://127.0.0.1:8000`을 사용합니다. |

루트에 `.env`를 만들 필요가 없습니다. Git에는 두 예시 파일만 포함합니다. `VITE_` 값은 브라우저에 노출될 수 있으므로 DB 접속 정보와 비밀 키는 백엔드에서만 관리하세요.

**개발 DB를 설정한 경우에만** [DB 적용 절차](docs/DATABASE.md#추후-개발-db에-처음-적용할-때)에 따라 `backend`에서 `.\.venv\Scripts\python -m alembic upgrade head`를 실행합니다. 이 명령은 실제 DB 스키마를 변경합니다. 기본 설치와 서버 실행에서는 건너뛰세요.

### 서버 실행

PowerShell 창 두 개를 **각각 저장소 루트에서** 열고 아래 명령을 실행하세요. 서버를 사용하는 동안 두 창을 열어 두세요.

**창 1 · 백엔드**

```powershell
cd backend
.\.venv\Scripts\python -m
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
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
    select["역할과 페이지 선택"] --> edit["속성에서 직접 편집"]
    select --> chat["AI 대화에서 요청 전송"]
    chat -->|검증 성공| stage
    edit --> stage["가운데 화면에 즉시 반영"]
    stage --> view["역할·화면 크기 전환"]
    view -->|미리보기| preview["전체 폭으로 페이지 확인"]
    preview -->|편집기로| select
```

- **왼쪽 페이지와 레이어**에서 페이지, 상단바, 사이드바, 본문을 선택하면 오른쪽의 속성이 바뀝니다. 페이지 이름·메뉴 이름과 홈 인사말을 수정하거나 프로필, 인사말, 빈 화면 안내를 켜고 끌 수 있습니다.
- **가운데 미리보기**에서 사용자와 관리자를 전환합니다. 사용자 배경은 밝은 회색, 관리자 배경은 네이비 `#14185A`입니다. 상단바는 56px이고 사이드바는 220px에서 72px로 접힙니다. 브라우저 폭이 1024px 미만이면 홈 메뉴와 양쪽 편집 패널을 버튼으로 엽니다. 편집 중 **모바일**을 선택하면 넓은 화면에서도 홈 메뉴가 드로어로 열립니다.
- **미리보기** 버튼을 누르면 편집 패널이 숨겨지고 홈이 브라우저 전체 폭으로 표시됩니다. 모바일 선택은 편집 중에만 적용됩니다. 전체 폭에서는 브라우저 폭이 1024px 이상이면 고정 메뉴, 1024px 미만이면 드로어가 표시됩니다. **편집기로**를 누르면 이전 화면 크기 선택과 편집 내용이 유지됩니다.
- **오른쪽 AI 대화**에서 역할과 페이지를 선택해 변경을 요청합니다. **속성**으로 전환하면 직접 편집할 수 있습니다. 폭 1024px 이상에서는 패널 왼쪽 경계를 끌거나 초점을 두고 좌우 방향키로 폭을 조절합니다. 경계를 두 번 클릭하면 기본 폭으로 돌아갑니다. 좁은 화면에서는 도구 모음 오른쪽의 반짝이 버튼으로 열며 620px 미만에서 대화가 전체 화면으로 표시됩니다.
- 왼쪽 하단의 API 상태는 최초 로드와 새로 고침 버튼을 누를 때 확인합니다. API가 꺼져 있어도 화면 편집은 가능합니다.

**역할별 편집**으로 사용자와 관리자 각각의 홈 설정, 페이지, 메뉴 순서, 현재 페이지, 대화와 초안을 따로 유지합니다. 새로고침하면 편집 내용과 대화가 초기화됩니다. 이미 생성된 프로젝트 폴더는 유지됩니다.

편집기의 역할 전환은 화면 미리보기입니다. [관리자 로그인](#생성한-앱의-관리자-첫-로그인)은 생성한 앱에서 사용합니다. 편집기의 영구 저장, 배포는 향후 기능입니다.

## AI 대화

[두 서버](#서버-실행)를 실행합니다. [OpenAI 키](https://developers.openai.com/api/docs/quickstart)는 FastAPI 프로세스의 환경변수나 `backend/.env`의 `OPENAI_API_KEY`에만 설정하세요. 서버는 요청마다 설정을 읽으며 이미 정의된 환경변수를 우선합니다. 파일에서만 바꾼 값은 다음 요청부터 반영됩니다. 셸 설정을 바꿨다면 해당 셸에서 FastAPI를 다시 시작하세요.

`OPENAI_MODEL`을 생략하거나 비우면 [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra)를 사용합니다. 서버는 앞뒤 공백을 제거하고 소문자로 변환하므로 `GPT-6.3-Astra`도 API ID `gpt-6.3-astra`로 처리합니다.

### 모델 선택

1. 편집기 상단 **AI 설정**에서 현재 모델과 서버 기본값을 확인합니다. 창을 열면 로컬 `GET /api/ai/models`로 설정만 확인합니다. 처음에는 **서버 기본값 사용**이 선택되어 전송 시점의 설정을 따릅니다.
2. **목록 조회**를 누르면 `GET /api/ai/models?check=true`를 통해 서버가 [OpenAI 모델 목록](https://developers.openai.com/api/reference/resources/models/methods/list)을 조회합니다. 편집 내용은 보내지 않습니다. 계정 목록에 있고 [Builder가 지원하는](backend/app/services/ai.py) Responses API 구조화 텍스트 모델만 선택할 수 있습니다.
3. 모델을 고르고 **저장**하면 이 사이트의 브라우저 저장소에 모델 ID만 남습니다. 새로고침해도 유지되며 서버 설정은 바뀌지 않습니다. **기본값 복원 → 저장**으로 선택을 지우면 다시 서버를 따릅니다. **취소**, 닫기 또는 Esc는 저장 전 선택을 버립니다.

키가 없거나 목록 조회에 실패하면 서버 설정과 연결을 확인한 뒤 **다시 조회**하세요. 이전에 선택한 모델이나 서버 기본값을 사용할 수 없으면 목록에서 다른 모델을 직접 고르세요. AI에 수정을 요청할 때도 서버가 지원 여부와 계정 목록을 다시 확인합니다. 확인할 수 없으면 생성을 중단하며 다른 모델로 자동 전환하지 않습니다. 목록에 있는 모델도 실제 요청 시 권한이나 사용 한도로 거절될 수 있습니다.

### 한 번에 요청하고 이어서 수정하기

1. 오른쪽 **AI 대화** 상단에서 대상 역할과 페이지를 확인하세요. 예를 들어 “공지 페이지를 추가하고 일정과 장소를 표로 보여 줘. 홈에는 공지 페이지로 가는 버튼을 넣어 줘.”처럼 여러 변경을 함께 요청할 수 있습니다. **입력 확장**으로 긴 내용을 편집하고 Shift+Enter로 줄을 바꿉니다.
2. **Enter 또는 전송**을 누르면 즉시 요청합니다. 입력 중, 한글 조합을 확정하는 Enter, 공백뿐인 내용, 예시 선택으로는 보내지 않습니다. 검증한 변경을 한 역할에 적용하고 해당 페이지와 결과 요약을 표시합니다. 독립적으로 처리한 항목이 있으면 **부분 적용**과 함께 보류한 항목별 사유와 다음 행동을 안내합니다.
3. “그 표에 시간 열도 추가해 줘.”처럼 이어서 수정하세요. **이번 변경 되돌리기**는 해당 역할의 마지막 요청 한 건을 묶어서 되돌립니다. 직전 페이지와 대화 맥락이 복원되고 기존 페이지에 이후 직접 수정한 속성은 남습니다. 마지막 요청으로 새로 만든 페이지는 그 안의 수정까지 함께 사라집니다.
4. 전송 중 **취소**하거나 역할·페이지를 바꾸거나 직접 편집하면 대기 중인 결과를 폐기합니다. 한도 초과, 키 누락, 시간 초과, 처리 불가, 잘못된 응답에도 기존 화면과 입력을 유지합니다. 이미 전송한 요청에는 비용이 발생할 수 있습니다.

**전송 범위** — 브라우저는 로컬 `POST /api/ai/chat`으로 현재 요청, 전송 시점의 역할, 두 역할의 최신 화면 정의와 포함 여부, 현재 역할의 직전 요청·요약을 보냅니다. 서버가 요청에서 대상 역할을 정한 뒤 그 역할의 화면 정의를 모델에 전달합니다. 전송 탭과 대상이 같을 때만 직전 요청과 요약을 함께 전달합니다. 본문에서 입력한 값과 선택한 파일, 미리보기 행, 샘플 글, 이전 대화 전체와 생성 폼의 접속 정보는 AI에 전송하지 않습니다. 문구와 페이지에 개인정보, 비밀번호, 키, DB 정보, 파일 경로를 넣지 마세요.

**지원 범위** — 홈 이름은 24자, 인사말은 50자입니다. 프로필·인사말·빈 화면 안내와 사이드바 접힘을 설정할 수 있습니다. 홈은 항상 유지하며 페이지와 메뉴 이름·순서, 본문의 문구·목록·표·버튼을 추가·수정·삭제할 수 있습니다. 메뉴는 페이지 순서와 같습니다. 버튼은 같은 역할의 페이지 이동, 같은 페이지의 폼 제출과 모달 열기를 지원합니다. 동작과 대상이 없는 버튼은 비활성입니다. 블록이 있는 페이지에는 빈 화면 안내가 나타나지 않습니다. [입력과 저장](#입력과-저장), [엑셀 업로드](#엑셀-업로드), [공지 관리](#공지-관리와-사용자-조회)를 추가할 수 있습니다. 임의의 HTML·스크립트·SQL 실행, 외부 링크와 임의 스타일은 지원하지 않습니다.

[서버](backend/app/services/ai.py)는 [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create/)에 `store: false`와 구조화된 결과 형식을 지정합니다. 대화 입력에는 500자 제한이 없으며 대화 출력 토큰 수를 별도로 지정하지 않습니다. 모델의 입력·출력 및 사용량 한도와 서버 요청 본문 8 MiB 제한은 적용됩니다. 서버는 목록 조회 8초, 모델 응답 1회당 180초, 브라우저는 각각 12초와 380초까지 기다립니다. 서버 프로세스별로 한 건씩 처리하고 중복 요청은 HTTP 409로 알립니다. 대화 결과 검증이 실패하면 서버가 한 번만 수정을 요청할 수 있습니다. 이때 두 호출의 사용량이 모두 확인되면 합산해 전달합니다. 두 번째 검증도 실패하면 변경을 적용하지 않습니다.

실제 모델을 호출하지 않고 검증하려면 별도 PowerShell에서 FastAPI를 실행하기 전에 `$env:OPENAI_MOCK='1'`을 설정하세요. 첫 줄에 `모의:페이지`, 다음 요청에 `모의:후속`을 입력하거나 아래 공지 요청을 사용하세요. 모의 응답은 실제 모델의 자연어 해석을 검증하지 않습니다. [공지 화면 검증 기록](docs/AI_VERIFICATION.md#공지-관리와-공개-조회)을 참고하세요.

### 입력과 저장

- “텍스트 area 영역이 있고 그 안에서 내가 텍스트를 입력할 수 있는 영역을 만들어줘”를 보내면 현재 페이지에서 곧바로 여러 줄을 입력할 수 있습니다. 이때 저장 버튼이나 DB는 추가되지 않습니다. “높이를 240px로 바꿔줘”, “배경색을 #EAF2FF로 바꿔줘”처럼 이어서 고칠 수 있습니다.
- 관리자 탭에서 “입력한 내용을 저장할 수 있게 해줘”를 추가로 보내면 같은 입력란과 값을 유지한 채 저장 폼으로 바뀝니다. **저장**을 눌러야 처리됩니다. 편집기는 탭의 샘플에 추가하고, 생성 앱은 관리자 인증 후 해당 데이터의 API를 호출합니다. 저장 실패 시 내용을 고쳐 다시 제출할 수 있습니다. 편집 중인 입력은 해당 페이지를 떠나거나 새로고침하면 사라집니다.
- 일반 입력, 숫자, 선택, 체크, 날짜와 파일 선택도 사용할 수 있습니다. 독립 파일 선택란은 파일을 전송하지 않습니다. 저장 동작이 없는 폼은 입력값만 검사합니다. 행·열·카드·탭·모달로 배치하고 간격·정렬·폭·높이·글꼴 크기·색상·모서리를 바꿀 수 있습니다.
- “거래처 관리 화면 만들어줘”, “상품 관리 화면 만들어줘”는 각자 별도 필드와 검색·등록·상세·수정·삭제가 있는 화면을 만듭니다. 생성 앱의 쓰기는 관리자 전용입니다. 사용자에게는 해당 조회 화면과 읽기 권한이 함께 있어야 데이터가 표시됩니다. **이번 변경 되돌리기**는 화면 정의에만 적용되며 저장한 데이터는 삭제하지 않습니다.

### 엑셀 업로드

“엑셀 업로드 하는 페이지를 만들어줘”를 보내고 파일을 선택하세요. [미리보기](skeleton/frontend/src/WorkbookInput.tsx)는 실제 파일을 이 앱의 `POST /api/xlsx/preview`로 전송합니다. 첫 행을 열 이름으로 사용하며 20행씩 확인할 수 있습니다. 이 단계에는 로그인과 DB가 필요하지 않습니다. 프론트엔드만 생성했다면 미리보기 API가 있는 서버를 연결하세요.

- 단일 시트의 `.xlsx` 한 개를 사용하세요. 최대 2 MiB, 압축 해제 후 16 MiB, 50열, 헤더 제외 1,000행입니다. 헤더 공백·중복, 수식과 매크로는 허용하지 않습니다.
- “거래처 엑셀 업로드 페이지 만들어줘”는 관리자에게 거래처명과 연락처 열을 연결합니다. 편집기의 **샘플에 추가**는 메모리에서만 동작합니다. 생성 앱은 로그인한 관리자가 파일을 선택하면 `/api/admin/partners/import/preview`에서 오류를 검사합니다. **저장 확정**을 눌러야 같은 파일을 `/import/confirm`에 다시 보내며, 재검증에 실패하면 한 행도 저장하지 않습니다.

[입력·업로드 검증과 화면 캡처](docs/AI_VERIFICATION.md#입력과-업로드)를 참고하세요.

### 공지 관리와 사용자 조회

1. 사용자 탭에서 **“관리자 화면에서는 공지를 관리할 수 있어야해”**를 한 번 보냅니다. 관리자 메뉴에 **공지 관리**가 열립니다. 생성 창에서 관리자를 제외했다면 **확인 필요**에서 관리자 화면을 포함할지 묻습니다. 입력창에서는 전송한 내용만 지우고 응답을 기다리는 동안 작성한 새 초안은 유지합니다. **관리자 포함하고 다시 요청**을 누르면 대화에 남은 원문을 다시 보내고 다음 생성 설정에도 관리자를 포함합니다. 문답과 초안은 역할별로 임시 보관하며 새로고침하면 초기화됩니다.
2. **공지 등록**에서 제목과 본문을 입력합니다. 임시저장한 글은 관리자만 볼 수 있습니다. 게시, 게시 중지와 재게시를 목록에서 전환합니다. 제목을 누르면 상세가 열립니다. 검색어는 제목과 본문에서 찾고 상태를 함께 적용합니다.
3. **“상태 필터 옆에 초기화 버튼을 두고 메뉴명을 공지 관리센터로 바꿔줘”**로 메뉴와 버튼 위치를 바꿔도 페이지 ID와 글은 유지됩니다. **“사용자에게도 게시한 공지를 보여줘”**를 별도로 보내면 사용자에게 게시된 공지 목록과 상세가 생깁니다.
4. **“공지 관리와 문자 발송을 추가해줘”**는 공지 관리만 적용하고 문자 발송 보류 사유를 알려 줍니다. 승인 등 미지원 조건에 의존하는 동작은 적용을 보류합니다. **이번 변경 되돌리기**로 화면과 선택, 대화 맥락을 복원합니다. DB 기록과 이미 만든 폴더는 그대로 둡니다.

편집기의 **샘플 데이터**는 역할을 오가도 유지되며 새로고침하면 초기화됩니다. 예전 형식으로 데이터 정의 없이 만든 거래처 화면은 생성 앱에서도 샘플을 사용합니다. AI는 화면만 편집하며 실제 글을 게시하거나 삭제하지 않습니다.

### AI 토큰 사용량

왼쪽 패널 하단에서 **최근 요청**과 **이 탭 누적**을 확인하세요. 좁은 화면에서는 **페이지 목록**을 엽니다. **AI 토큰 사용량**을 클릭하거나 Enter·Space로 펼치면 각각의 입력·출력과 최근 요청에 사용한 모델 ID를 볼 수 있습니다.

- **집계 범위**는 이 탭에서 받은 모든 모델의 대화 응답입니다. [서버](backend/app/services/ai.py)는 Responses API의 `usage`에서 `input_tokens`, `output_tokens`, `total_tokens`만 확인합니다. 캐시된 입력과 추론 출력은 이미 포함되어 있습니다. 거절·불완전 응답에도 유효한 사용량이 있으면 한 번 집계합니다. 화면 적용과 되돌리기는 수치를 바꾸지 않습니다.
- **—**는 수치를 확인하지 못했다는 뜻입니다. 집계할 값이 없거나 응답 전에 취소하면 누적을 유지합니다. 전송된 요청에는 비용이 발생할 수 있으므로 탭 합계와 계정 전체 사용량은 다를 수 있습니다.
- **호출 한도 잔여**는 현재 모델의 마지막 응답 시점에 남은 토큰과 한도, 초기화 예정 시각입니다. [OpenAI 호출 한도](https://developers.openai.com/api/docs/guides/rate-limits)는 여러 모델이 공유할 수 있으며 계정 잔액과 별개입니다. 서버는 같은 응답의 `x-ratelimit-remaining-tokens`, `x-ratelimit-limit-tokens`, `x-ratelimit-reset-tokens`를 검증합니다. 값이 빠지거나 만료되면 숫자를 숨깁니다. 오류나 모델 변경을 확인한 경우에도 다음 유효한 응답까지 추정하지 않습니다. 별도 조회나 주기적인 요청은 없습니다.

새로고침하면 `sessionStorage`에서 최근·누적 토큰 수만 복원합니다. 저장이 차단되면 현재 화면의 메모리에서만 집계합니다. 집계 기록에 모델 ID, 요청 문장, 응답 원문, 키와 헤더를 남기지 않습니다. [직접 선택한 모델 설정](#모델-선택)은 기존처럼 `localStorage`에서 유지됩니다.

이전 호출 기록과 이번 모의 응답 검사 범위는 [AI 화면 편집 검증](docs/AI_VERIFICATION.md)에서 확인할 수 있습니다.

## 독립 프로젝트 생성

[두 서버](#서버-실행)를 실행하고 편집기에서 역할별 화면을 확인한 뒤 상단 **프로젝트 생성**을 누릅니다. 전체 폭 미리보기에서는 **편집기로** 돌아오세요. 생성에는 로컬 FastAPI가 필요합니다. 외부 AI를 호출하지 않습니다.

1. **기본 정보**에서 프로젝트명과 선택 사항인 설명을 입력합니다. **찾기**로 부모 폴더를 선택하거나 기존 로컬 폴더의 절대 경로를 입력하세요. 선택을 취소하면 이전 경로가 남습니다. 폴더명과 DB명은 자동 추천되며 각각 고칠 수 있습니다. 최종 경로는 Builder 저장소 밖의 새 폴더여야 합니다. 같은 이름의 파일이나 빈 폴더가 있어도 덮어쓰지 않습니다.
2. **구성 및 설치**에서 프론트엔드와 백엔드 중 하나 이상을 선택합니다. 둘 다 기본 선택이며 포트는 각각 `5174`와 `8001`입니다. 두 서버의 포트는 달라야 합니다. 프론트엔드는 사용자 홈 `/`와 관리자 홈 `/admin`을 기본으로 포함합니다. 관리자 옵션에는 로그인 `/login`이 함께 들어갑니다. 역할은 하나 이상 선택하세요.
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

선택한 구성만 실행합니다. [사용자 홈](http://127.0.0.1:5174/)은 로그인 없이 열립니다. 관리자만 포함하면 `/`에서 [로그인](http://127.0.0.1:5174/login)으로 이동합니다. 사용자만 포함하면 `/login`과 `/admin`은 열리지 않습니다. 생성된 프론트엔드는 `src/generated.json`에 프로젝트명, 역할 선택, 호환용 `screen` 6개 필드와 선택한 역할만 담은 `screens`를 사용합니다. 이전 형식은 공통 홈으로 열립니다. 등록된 사용자 페이지는 `/이름`, 관리자 페이지는 `/admin/이름` 형식의 내부 경로를 사용합니다. 별도 경로가 없는 페이지는 역할 경로를 유지합니다. 페이지 정의는 정적 파일에 포함되므로 관리자 화면에도 비밀값이나 실제 보호 대상 데이터를 넣지 마세요. 편집기, 대화, 샘플 글, 모델, AI 호출 코드는 생성하지 않습니다.

공지 화면을 선택한 역할에 따라 `/admin/notices`와 `/notices`, `/notices/{id}`가 열립니다. 관리자는 인증과 최초 비밀번호 변경을 완료해야 합니다. 생성 앱의 공지는 `/api/admin/notices`와 `/api/notices`를 사용합니다. 공지를 포함하면 [공지 이관](skeleton/backend/alembic/versions/0003_notices.py)을, 거래처·상품·저장 폼 등 일반 데이터 정의가 있으면 [일반 데이터 이관](skeleton/backend/alembic/versions/0004_entities.py.in)을 포함합니다. 생성 앱의 백엔드에서 Alembic을 `head`까지 적용하세요. DB나 서버를 준비하지 않았으면 조회·저장을 막고 설정 안내를 표시합니다. 거래처 관리 경로는 `/admin/partners`입니다.

생성 폴더의 기본 문서는 `README.md`, `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `PLAN.md`, `docs/DATABASE.md`, `docs/BACKEND_VERIFICATION.md`입니다. [프로젝트 생성 API 보고서](backend/PROJECT_GENERATOR_REPORT.md)에서 요청·응답과 재시도 조건을 확인할 수 있습니다.

### 생성한 앱의 관리자 첫 로그인

**신규 로컬 프로젝트의 초기 아이디는 `admin`, 비밀번호는 `admin123`입니다.** 첫 로그인에서 반드시 변경하세요. 초기 계정을 그대로 둔 채 서버를 외부에 공개하지 마세요. [생성 앱의 마이그레이션](skeleton/backend/alembic/versions/0002_user_auth.py)은 `users.password`에 bcrypt 해시를 저장하며 `must_change_password`를 켭니다. Builder 자체의 `0001`과 생성 앱의 리비전은 별도로 관리됩니다.

| 생성 옵션 | 로그인 전 준비 |
| --- | --- |
| 기본 구성 | 새 PostgreSQL DB에 Alembic `head`까지 적용됐는지 확인하고 생성한 두 서버를 실행하세요. 로컬 환경 파일을 선택하면 생성기가 백엔드에 프로젝트 전용 `SECRET_KEY`와 `DATABASE_URL`을 설정합니다. |
| DB 생성 또는 마이그레이션 생략 | [생성 앱의 DB 안내](skeleton/docs/DATABASE.md)에 따라 새 전용 DB를 준비하고 백엔드의 `DATABASE_URL`을 확인하세요. 생성한 앱의 `backend`에서 의존성 설치 후 `.\.venv\Scripts\python.exe -m alembic upgrade head`를 실행하세요. |
| 로컬 환경 파일 생략 | [생성 앱의 실행 안내](skeleton/README.md#백엔드)에 따라 백엔드에 `DATABASE_URL`과 별도 `SECRET_KEY`를 설정한 뒤 실행하세요. DB 정보와 서명 키는 프론트엔드에 넣지 마세요. |
| 프론트엔드만 생성 | 인증 API와 계정이 준비될 때까지 관리자 홈을 사용할 수 없습니다. 신뢰하는 인증 서버의 주소를 `VITE_API_PROXY_TARGET`에 지정하고 Vite를 다시 시작하세요. |

1. [로그인](http://127.0.0.1:5174/login)에서 초기 아이디와 비밀번호를 직접 입력합니다. 첫 로그인에서는 서버가 관리자 기능을 차단합니다.
2. **첫 로그인 비밀번호 변경**에서 현재 비밀번호와 새 비밀번호, 확인값을 입력합니다. 새 비밀번호는 현재 값과 다르고 공백만으로 구성되지 않은 8자 이상, UTF-8 기준 72바이트 이하의 값이어야 합니다. 변경하면 기존 토큰이 모두 무효화됩니다.
3. 새 비밀번호로 다시 로그인합니다. 서버에서 관리자 권한과 변경 완료를 확인하면 [관리자 홈](http://127.0.0.1:5174/admin)이 열립니다. 프로필을 숨겨도 상단 **로그아웃**은 유지됩니다. 토큰은 탭 메모리에서만 사용하며 로그아웃, 새로고침, 만료 후에는 다시 로그인해야 합니다.

상태 확인 API는 DB와 키 없이도 응답합니다. 로그인에 실패하면 생성 앱의 프록시 주소, 백엔드 설정, DB 연결과 마이그레이션을 확인하세요. 관리자 화면을 빼고 백엔드에 초기 계정을 만들었다면 [화면 없이 비밀번호 변경](skeleton/README.md#관리자-첫-로그인) 절차를 따르세요.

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

직접 편집과 상태 확인에서는 화면이나 대화를 보내지 않습니다. 프로젝트 생성 창의 구성 검사와 생성 요청에는 선택한 역할의 화면이 포함됩니다. 제외한 역할은 요청에서 빈 기본 화면으로 대체하고 생성 파일에서 생략합니다. DB 접속 비밀번호는 DB 확인, 생성, 재시도에만 사용합니다. 프록시 대상은 신뢰하는 로컬 FastAPI 주소로 두세요. 빌드한 정적 파일에는 개발 서버 프록시가 포함되지 않습니다.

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
node --experimental-strip-types --test frontend/tests/ai.test.mjs
node --experimental-strip-types --test frontend/tests/auth.test.mjs
node --experimental-strip-types --test frontend/tests/records.test.mjs
node --experimental-strip-types --test frontend/tests/interactive.test.mjs
Set-Location backend
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m alembic heads
.\.venv\Scripts\python.exe -m alembic upgrade head --sql
.\.venv\Scripts\python.exe -m alembic downgrade 0001:base --sql
```

빌드는 TypeScript 검사 후 `frontend/dist`를 생성합니다. Alembic의 `--sql` 명령은 DB 없이 SQL만 출력합니다. 화면은 브라우저 폭 1024px와 1023px에서 사이드바와 드로어 전환을 확인하고, 모바일 폭에서 역할 전환과 모의 대화·되돌리기를 확인합니다.

### 의존성 관리

최초 설치의 `pnpm install`은 의존성 선언이 달라지면 잠금 파일을 갱신할 수 있습니다. 잠금 파일을 바꾸지 않고 일치 여부를 검증할 때만 저장소 루트에서 `pnpm.cmd --dir frontend install --frozen-lockfile`을 실행하세요. 선언과 잠금 파일이 다르면 설치가 중단됩니다.

프론트엔드는 `frontend/pnpm-lock.yaml`, 백엔드는 직접·간접 의존성의 버전을 고정한 `backend/requirements.txt`로 복원합니다. 백엔드 직접 의존성의 범위는 `backend/requirements.in`에서 관리합니다. 변경할 때는 깨끗한 가상환경에 `requirements.in`을 설치하고 `python -m pip freeze` 결과로 `requirements.txt`를 갱신한 뒤 다시 검증합니다.

## 프로젝트 구조

| 경로 | 용도 |
| --- | --- |
| `frontend/src/App.tsx`, `Panels.tsx` | 편집기 배치, 속성, 역할별 상태 |
| `frontend/src/HomePreview.tsx`, `preview.css` | 역할별 홈과 반응형 메뉴 |
| [편집기 블록](frontend/src/PageContent.tsx), [독립 앱 블록](skeleton/frontend/src/PageContent.tsx) | 문구, 목록, 표, 내부 이동 버튼 |
| [AiSettingsDialog.tsx](frontend/src/AiSettingsDialog.tsx), [AiDialog.tsx](frontend/src/AiDialog.tsx), [ai.ts](frontend/src/ai.ts), [ai.css](frontend/src/ai.css) | 모델 설정, 전송 범위 안내, AI 대화, 응답 검증과 즉시 적용 |
| [api/ai.py](backend/app/api/ai.py), [services/ai.py](backend/app/services/ai.py) | Builder 전용 AI 요청과 응답 검증 |
| [ProjectDialog.tsx](frontend/src/ProjectDialog.tsx), [projects.ts](frontend/src/projects.ts) | 프로젝트 생성 입력, 검증, 진행 조회, 재시도 |
| [backend/app/main.py](backend/app/main.py), [api/projects.py](backend/app/api/projects.py) | FastAPI 상태 확인과 로컬 생성 API |
| [backend/app/services/](backend/app/services/) | 폴더와 템플릿 처리, 새 DB 생성, 설치와 검증 |
| [skeleton/](skeleton/) | 생성 프로젝트용 문서, 프론트엔드와 백엔드 원본 |
| [AdminAccess.tsx](skeleton/frontend/src/AdminAccess.tsx), [auth.ts](skeleton/frontend/src/auth.ts), [auth.py](skeleton/backend/app/auth.py) | 생성 앱 전용 로그인, 비밀번호 변경과 관리자 권한 확인 |
| `backend/app/models.py`, `backend/alembic/` | SQLAlchemy 모델과 Alembic 스키마 이력 |
| [docs/DATABASE.md](docs/DATABASE.md) | PostgreSQL 준비, 변경, 롤백 절차 |

로컬 Git 브랜치는 `main`, 설정된 `origin`은 `https://github.com/full29994782/project_builder.git`입니다. `git config --local --get remote.origin.url`로 로컬 설정만 확인할 수 있습니다. 실제 원격 저장소의 상태와 접근 권한은 확인하지 않았습니다.
