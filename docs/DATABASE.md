# PostgreSQL 및 스키마 변경 안내

Builder 자체의 개발용 PostgreSQL 데이터베이스는 `project_builder`입니다. 기본 실행과 상태 확인에는 DB가 필요 없으며 테이블을 자동 생성하지 않습니다. 아래 [오프라인 확인](#오프라인-확인)까지는 PostgreSQL 없이 진행할 수 있습니다.

## 독립 프로젝트의 DB

[프로젝트 생성](../README.md#독립-프로젝트-생성)에서 선택하는 DB는 생성물 전용입니다. Builder의 개발 DB 설정과 별개입니다.

- 로컬 PostgreSQL의 `localhost`, `127.0.0.1` 또는 `::1`을 사용합니다. 기본 포트는 5432, 기본 사용자는 `postgres`입니다. 연결 테스트에는 관리 DB인 `postgres` 접속이 필요하며 새 DB를 만들 계정에는 생성 권한도 필요합니다.
- **DB 생성**을 켜면 새 이름인지 확인합니다. 이름이 겹치면 다른 이름을 사용하세요. 새 DB에만 선택한 Alembic 마이그레이션을 적용합니다. DB 생성을 끄면 연결, 생성, 마이그레이션을 모두 건너뜁니다.
- **로컬 `.env` 생성**을 선택하면 생성물의 `backend/.env`에 접속 정보가 들어갑니다. Git과 로그에 남기지 마세요. 프론트엔드의 `VITE_API_PROXY_TARGET`에는 로컬 API 주소만 지정합니다.
- 생성 중 실패하면 완료한 작업이 남을 수 있습니다. 같은 탭에서 **프로젝트 생성**을 다시 열어 사유를 확인하세요. 창을 닫기 전에 비밀번호를 입력했다면 다시 입력한 뒤 재시도하세요. 이미 생성한 파일이나 DB를 임의로 덮어쓰거나 삭제하지 마세요. 생성 이후 절차는 [생성 프로젝트의 DB 안내](../skeleton/docs/DATABASE.md)를 참고하세요.

## 구성과 초기화 상태

- `backend/app/models.py`에 SQLAlchemy 2의 `Base`와 `User` 모델을 정의했습니다. `Base.metadata`가 스키마 비교의 기준입니다.
- `backend`에 `alembic.ini`, `alembic/env.py`, 리비전 템플릿과 첫 리비전이 이미 있으므로 Alembic을 다시 초기화하지 않습니다.
- `alembic/env.py`의 오프라인 모드는 PostgreSQL 문법으로 SQL만 생성합니다. 온라인 모드는 명시한 `DATABASE_URL`과 psycopg 3 드라이버로 연결합니다. FastAPI 기동 시에는 마이그레이션을 실행하지 않습니다.
- 첫 리비전 `0001`은 `users`를 만들고, Alembic이 적용 버전을 `alembic_version`에서 관리합니다. 실제 적용 전에는 이 테이블들이 존재한다고 가정하지 않습니다.

| 테이블 | 열 | 의미 |
| --- | --- | --- |
| `users` | `id` | 자동 발급되는 정수 기본 키 |
| `users` | `email` | 필수, 최대 255자, 중복 불허 |
| `users` | `created_at` | 시간대가 포함된 생성 시각, DB 기본값 `now()` |
| `alembic_version` | `version_num` | 현재 적용한 리비전 번호. 첫 적용 후 `0001` |

`users`는 초기 스키마 예시입니다. 계정 생성, 로그인, 역할 관리 API는 구현하지 않았으며 사용자 데이터도 입력하지 않습니다.

## 오프라인 확인

[README](../README.md)의 의존성 설치를 마친 뒤 루트에서 PowerShell을 엽니다. 이후 명령도 같은 창의 `backend` 디렉터리에서 실행합니다.

```powershell
Set-Location backend
$python = ".\.venv\Scripts\python.exe"
& $python -m alembic heads
& $python -m alembic history
& $python -m alembic upgrade head --sql
& $python -m alembic downgrade 0001:base --sql
```

첫 두 명령에서 `0001 (head)`와 `<base> -> 0001`을 확인합니다. 업그레이드 SQL에는 두 테이블 생성과 버전 기록이, 다운그레이드 SQL에는 `users` 삭제와 버전 행 삭제가 포함됩니다. 오프라인 롤백에는 현재 DB 버전을 조회할 수 없어 출발 리비전과 도착 리비전을 함께 적습니다.

## 추후 개발 DB에 처음 적용할 때

DB 사용이 승인된 뒤에만 진행합니다. Alembic은 기존 DB에 스키마를 적용하므로 개발용 `project_builder`가 없으면 먼저 생성합니다. 아래 예시는 로컬 PostgreSQL이 실행 중이고 `createdb.exe`가 PATH에 있으며 기본 접속 계정에 DB 생성 권한이 있는 경우입니다. DB가 이미 있으면 이 명령을 건너뜁니다.

```powershell
createdb.exe --host=localhost --port=5432 project_builder
```

스키마 변경 권한이 있는 계정으로 다음 절차를 진행합니다.

1. [backend/.env.example](../backend/.env.example)을 참고해 `backend/.env`에 `DATABASE_URL`을 설정합니다. 위와 같이 `backend` 폴더에 있다면 파일이 없을 때만 `Copy-Item .env.example .env`를 실행합니다. 로컬 예시는 `postgresql+psycopg://localhost:5432/project_builder`입니다. URL에 특수 문자가 포함된 계정 정보는 URL 인코딩합니다.
2. 셸의 `DATABASE_URL`이 `backend/.env`보다 우선합니다. 어느 쪽에도 값이 없으면 온라인 명령은 접속 전에 중단됩니다. 적용 전에 대상 호스트와 DB 이름을 확인합니다. 실제 접속 정보는 Git, 프론트엔드 환경변수, 로그에 남기지 않습니다.
3. 기존 데이터가 있다면 먼저 백업합니다. 아래 순서로 현재 리비전, 최신 적용 결과, 모델과의 차이를 확인합니다.

```powershell
& $python -m alembic current
& $python -m alembic upgrade head
& $python -m alembic current
& $python -m alembic check
```

첫 리비전만 있을 때 적용 결과는 `0001 (head)`입니다. PostgreSQL 클라이언트에서 아래 읽기 전용 쿼리로도 확인할 수 있습니다.

```sql
SELECT current_database();
SELECT version_num FROM alembic_version;
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = current_schema() AND table_name = 'users'
ORDER BY ordinal_position;
```

## 스키마 변경

1. 개발 DB가 현재 `head`에 있는지 확인하고 SQLAlchemy 모델을 수정합니다. 모델을 다른 파일에 추가했다면 Alembic이 해당 모델을 불러와 `Base.metadata`에 포함하도록 합니다.
2. 변경한 모델과 **실제 개발 DB**를 비교해 새 리비전을 만듭니다. 아래는 표시 이름 열을 추가하는 경우의 예입니다.

   ```powershell
   & $python -m alembic revision --autogenerate -m "add display name to users"
   ```

3. 생성된 파일에서 `down_revision`, `upgrade()`, `downgrade()`를 직접 검토합니다. 이름 변경이 삭제와 추가로 감지되거나 기존 행이 있는 테이블에 필수 열을 바로 추가하면 데이터 손실이나 적용 실패가 생길 수 있습니다. 필요한 데이터 변환과 기본값을 먼저 설계합니다.
4. 검토한 리비전에 대해 `upgrade head`, `current`, `check`를 순서대로 실행하고 되돌리기와 재적용도 별도 개발 환경에서 확인합니다. 이미 여러 환경에 적용한 리비전은 유지하고 후속 변경을 새 리비전에 담습니다.

## 롤백

**초기 리비전에서 한 단계 되돌리면 `users`와 그 데이터가 삭제됩니다.** 백업, 복원 가능 여부, 대상 DB와 현재 버전을 먼저 확인합니다. SQL 검토만 필요하면 위의 `--sql` 예시를 사용합니다.

```powershell
& $python -m alembic current
& $python -m alembic history
& $python -m alembic downgrade -1
& $python -m alembic current
```

특정 리비전까지 되돌릴 때는 `downgrade -1` 대신 `downgrade 0001`처럼 목표 번호를 명시합니다. `downgrade base`는 모든 리비전을 해제하며 버전 테이블은 비어 있는 채로 남을 수 있습니다. `upgrade head`로 구조를 다시 적용해도 삭제된 행은 복구되지 않습니다. 데이터 복구는 별도 백업을 사용합니다.
