# Project Builder 백엔드 검증 결과

최초 검증 · 2026-12-16 · Windows PowerShell 5.1 · 첫 커밋 전 `main` 로컬 파일 기준

DB와 키가 없는 상태로 API와 오프라인 마이그레이션 검증을 통과했다. 환경변수 예시를 백엔드와 프론트엔드로 분리한 뒤 기본 포트와 변경 포트에서 프록시 연결을 다시 확인했다. 파일 복사 방법은 [README](../README.md)의 환경변수 설정을 따른다.

## 항목별 결과

표의 `& $python`은 저장소 루트에서 `Set-Location backend` 후 `$python = ".\.venv\Scripts\python.exe"`로 지정한 실행 파일이다. 근거 경로와 줄 번호는 최초 검증 당시 기준이다. 당시 Alembic 스크립트는 `backend/migrations/`에 있었고, 현재는 [backend/alembic/](../backend/alembic/)에 있다.

| 항목 | 결과 | 실행 명령과 확인 결과 | 근거 |
| --- | --- | --- | --- |
| 1. 가상환경과 의존성 | 통과 | 루트에서 `py -3.12 --version`과 기존 가상환경 모두 3.12.6. `.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt` 실행 시 26개 모두 설치 상태였다. `& $python -m pip check` 결과는 `No broken requirements found.`였고 `pip freeze`도 일치했다. | `README.md:9–24`, `backend/requirements.in:1–7`, `backend/requirements.txt:1–26` |
| 2. DB 없는 기동 | 통과 | `& $python -m uvicorn app.main:app --host 127.0.0.1 --port 18081 --reload` 실행. GET `/health`, `/api/health` 모두 200과 `{"status":"ok"}`, `/docs` 200과 Swagger UI를 확인했다. `Invoke-RestMethod`도 두 경로에서 `ok`를 반환했다. `& $python -m unittest discover -s tests -v` 결과는 `Ran 1 test`, `OK`였다. | `backend/app/main.py:1–12`, `backend/tests/test_health.py:8–17` |
| 3. 설정과 비밀값 | 통과 | `dotenv_values`로 백엔드 예시의 `DATABASE_URL`과 `OPENAI_API_KEY`가 비어 있고 프론트엔드 예시에는 공개용 `VITE_API_PROXY_TARGET`만 있음을 확인했다. 온라인 Alembic의 `backend/.env` 경로와 셸 우선순위는 메모리에서 모의 입력으로 검증했다. URL이 없으면 접속 전에 중단된다. FastAPI는 키를 사용하지 않는다. | [backend/.env.example](../backend/.env.example), [frontend/.env.example](../frontend/.env.example), `backend/migrations/env.py` |
| 3. Git 제외 규칙 | 재확인 통과 | `git check-ignore -v --no-index`로 루트와 두 하위 폴더의 `.env`, 로컬 변형 파일, `backend/.venv/`와 `backend/venv/`가 제외됨을 확인했다. `git add --dry-run`에 두 예시 파일이 모두 표시됐다. | `.gitignore` |
| 4. 모델과 마이그레이션 | 통과 | `& $python -m alembic heads`와 `history`가 단일 `<base> -> 0001 (head)`를 가리켰다. `& $python -m alembic upgrade head --sql`과 `& $python -m alembic downgrade 0001:base --sql`로 생성·삭제 SQL을 확인했다. | `backend/app/models.py:7–18`, `backend/migrations/versions/0001_create_users.py:6–25`, `backend/migrations/env.py:9–37` |
| 5. 문서와 PowerShell | 통과 | `[System.Management.Automation.Language.Parser]::ParseInput`으로 두 문서의 PowerShell 코드 블록 11개를 검사해 구문 오류 0건을 확인했다. `createdb.exe --help`로 옵션과 DB 이름 위치만 대조했다. 폴더, Python, 환경변수, 기본 포트 8000과 5173, DB 이름 `project_builder`, 초기 적용·변경·롤백 절차를 파일과 대조했다. | `README.md`, `frontend/vite.config.ts`, `docs/DATABASE.md` |

## 세부 확인

- `importlib.metadata`로 Windows용 의존성을 `psycopg[binary]`까지 추적했다. 직접 의존성 7개와 간접 19개 모두 `==`로 고정돼 있다. 앱과 테스트의 외부 import 5개, 실행기 Uvicorn, PostgreSQL 드라이버 psycopg가 직접 목록과 일치한다. 누락되거나 사용 근거가 없는 패키지는 없었다.
- `.env`, DB 관련 환경변수, OpenAI 키 없이 기동했다. Python 감사 훅으로 앱 import와 FastAPI 시작 과정을 확인했다. 소켓 연결 시도가 없었고 SQLAlchemy와 psycopg도 로드되지 않았다. 엔진 생성과 연결은 Alembic의 `run_online()`에만 있다. 두 모드의 `target_metadata`는 모두 `Base.metadata`다.
- 모델의 PostgreSQL DDL과 0001의 오프라인 DDL이 일치했다. 세 열은 모두 `NOT NULL`이다. `id`는 정수 자동 증가 기본 키(`SERIAL`), `email`은 `VARCHAR(255) UNIQUE`, `created_at`은 `TIMESTAMP WITH TIME ZONE DEFAULT now()`다. 양쪽 모두 별도 인덱스 선언은 없다.
- 업그레이드 SQL에는 `CREATE TABLE alembic_version`, `CREATE TABLE users`, 버전 `0001` 삽입이 포함됐다. 롤백 SQL에는 `DROP TABLE users`와 버전 행 삭제가 포함됐다. 버전 테이블 자체를 삭제하는 구문은 없었다.
- 최초 검증에서는 기본 포트가 사용 중이어서 18081을 사용했다. 테스트 후 `Application shutdown complete`와 18081 수신 종료를 확인했다.
- 예시 분리 후 Vite(5173)에서 `/api/health`를 호출했다. `VITE_API_PROXY_TARGET`이 없거나 공백일 때는 FastAPI(8000)로, 셸에서 포트를 8001로 지정한 경우에는 해당 서버로 전달돼 모두 200과 `{"status":"ok"}`를 반환했다. 실제 `.env` 파일은 만들지 않았다.
- `pnpm.cmd --dir frontend lint`와 `build`가 통과했다. Chromium에서 페이지 이름 수정, 관리자 전환, 미리보기와 편집 복귀를 확인했다. README의 Mermaid 도식 두 개를 로컬에서 Mermaid 11.17.2로 렌더링해 확인했다.

## 최초 검증 당시 변경 내역 (예시 분리 전)

`git diff --stat` 출력은 비어 있었다. `git status --short --branch`에서 최초 커밋 전이며 파일이 모두 미추적 상태임을 확인했다. 아래 수치는 작업 전후 사본을 `git diff --no-index --stat`으로 비교한 결과다.

| 수정 파일 | 추가 / 삭제 | 내용 |
| --- | --- | --- |
| 이전 루트 예시 파일 | +2 / −2 | 주석 처리된 예시 URL을 제거하고 `DATABASE_URL=`, `OPENAI_API_KEY=`만 남겼다. 현재 두 항목은 `backend/.env.example`에 있다. |
| `README.md` | +2 / 0 | DB URL이 필요한 경우와 OpenAI 키를 사용하지 않는 현재 동작을 설명했다. |
| `docs/DATABASE.md` | +7 / −1 | 로컬 개발 DB가 없을 때의 생성 조건과 PowerShell 명령을 추가했다. |
| 합계 | +11 / −3 | 제품 관련 파일 3개. 이 검증 보고서 `docs/BACKEND_VERIFICATION.md`는 별도로 추가했다. |

## 미실행 범위와 후속 확인

- DB 생성, 접속, 쿼리, 온라인 Alembic 적용·비교·리비전 생성·롤백은 실행하지 않았다. 계정 권한, 실제 스키마와 복구 가능성은 검증 전이다. 초기 롤백은 `users` 데이터를 삭제한다.
- 기존 가상환경을 재사용했다. 새 가상환경 설치와 다른 운영체제는 검증하지 않았다. 다른 폴더명으로 가상환경을 만들 경우 Git 제외 여부를 확인해야 한다.
- 프론트엔드 의존성은 기존 설치본을 사용했다. GitHub에서의 직접 렌더링, 영구 저장·인증·AI 동작은 확인하지 않았다. 실제 데이터나 API 키를 사용하지 않았다.

## 2026-12-16 재검증 · Alembic 경로 변경 후

첫 커밋 `0542605`의 `backend/migrations/`와 현재 로컬 `main`의 `backend/alembic/`을 대조했다. `env.py`, `script.py.mako`, `versions/0001_create_users.py` 세 파일의 Git 해시가 각각 일치했다. [backend/alembic.ini](../backend/alembic.ini)의 `script_location = %(here)s/alembic`은 현재 경로를 가리킨다.

`backend`에서 기존 가상환경의 Python 3.12.6으로 아래 명령을 실행했다. 실제 DB에 접속하거나 SQL을 적용하지 않았다.

| 명령 | 확인 결과 |
| --- | --- |
| `& $python -m alembic heads`, `& $python -m alembic history` | 단일 헤드 `0001 (head)`와 이력 `<base> -> 0001 (head)`를 확인했다. |
| `& $python -m alembic upgrade head --sql` | `alembic_version`과 `users` 테이블을 생성하고 버전 `0001`을 삽입하는 SQL을 출력했다. |
| `& $python -m alembic downgrade 0001:base --sql` | `users` 테이블과 `alembic_version`의 `0001` 행을 삭제하는 SQL을 출력했다. 버전 테이블은 유지한다. |
| `& $python -m pip check`, `& $python -m unittest discover -s tests -v` | 의존성 오류가 없었고 두 상태 확인 경로를 검사하는 테스트 1건이 통과했다. |

셸에서 `UVICORN_HOST=0.0.0.0`, `UVICORN_PORT=9999`를 지정하고 [README의 백엔드 실행 명령](../README.md#서버-실행)으로 기동했다. 실제 수신 주소는 `127.0.0.1:8000`이었고 GET `/health`와 `/api/health` 모두 HTTP 200과 `{"status":"ok"}`를 반환했다. 5173 포트에 Vite가 실행 중이지 않아 프록시 경유 요청은 재검증하지 않았다. 확인 후 백엔드를 종료하고 8000 포트가 비었음을 확인했다.
