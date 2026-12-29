# {{PROJECT_NAME}} 데이터베이스

PostgreSQL 대상은 `{{DB_HOST}}:{{DB_PORT}}`의 `{{DATABASE_NAME}}`입니다. 백엔드가 있고 로그인 기능을 사용할 때 이 절차를 따르세요. DB 자동 생성을 생략했다면 먼저 전용 DB를 준비하세요.

## 접속 설정

`backend/.env.example`에서 DB명과 사용자명을 확인하세요. 로컬 `.env`가 없을 때만 예시를 복사하고 `YOUR_PASSWORD`를 URL 인코딩한 비밀번호로 바꾸세요. 셸의 `DATABASE_URL`이 파일보다 우선합니다. 연결 주소와 로컬 파일을 공유하지 마세요. 인증에 필요한 `SECRET_KEY` 설정과 첫 로그인 절차는 [실행 안내](../README.md)에 있습니다.

## Alembic

`backend`에서 아래 명령으로 이력과 SQL을 확인합니다. 오프라인 SQL 생성에는 DB가 필요하지 않습니다.

```powershell
.\.venv\Scripts\python.exe -m alembic heads
.\.venv\Scripts\python.exe -m alembic history
.\.venv\Scripts\python.exe -m alembic upgrade head --sql | ForEach-Object { $_ -replace '\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}', '[bcrypt]' }
.\.venv\Scripts\python.exe -m alembic downgrade 0002:0001 --sql
.\.venv\Scripts\python.exe -m alembic downgrade 0001:base --sql
```

오프라인 업그레이드도 실행할 때마다 새 salt로 bcrypt 해시를 계산하고 SQL 리터럴로 넣습니다. 위 명령은 화면에서 해시를 가린 검토용입니다. 가린 SQL을 적용하거나 원본 SQL을 로그와 저장소에 남기지 마세요. 오프라인 다운그레이드는 시작과 종료 리비전을 모두 지정합니다.

대상 DB를 확인하고 온라인 적용이 필요한 경우에만 같은 폴더에서 다음을 실행합니다.

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic current
```

## users 테이블

초기 리비전 `0001`은 기본 키 `id`, 필수 고유 이메일 `email`, 시간대를 포함한 생성 시각 `created_at`을 만듭니다. 최신 리비전 `0002`는 이메일을 선택 사항으로 바꾸고 아래 인증 필드를 추가합니다.

| 열 | 형식과 제약 | 용도 |
| --- | --- | --- |
| `username` | VARCHAR(50), 필수, 고유 | 로그인 아이디 |
| `password` | VARCHAR(255), 필수 | bcrypt 해시만 저장 |
| `role` | VARCHAR(20), 기본 `user` | 관리자 값은 `admin` |
| `is_active` | BOOLEAN, 기본 true | false이면 로그인과 기존 토큰 사용 거부 |
| `must_change_password` | BOOLEAN, 기본 false | true이면 관리자 기능 차단 |
| `token_version` | INTEGER, 기본 0 | 비밀번호 변경 시 1 증가해 이전 JWT의 `tv` 무효화 |

`0002`는 기존 행을 `user_<id>`라는 아이디로 보존하고 비활성화합니다. 이 계정들은 실제 비밀번호를 설정한 뒤에만 활성화하세요. 새 관리자는 `admin`으로 추가하며 최초 변경이 필요합니다. 같은 아이디가 이미 있으면 시드는 해당 행을 수정하지 않습니다.

**롤백 전에 백업하세요.** `0002`에서 `0001`로 되돌리면 초기 비밀번호 변경이 남은 시드 관리자만 삭제합니다. 비밀번호를 바꾼 관리자를 포함한 나머지 행에는 이메일이 없으면 고유한 `@example.invalid` 주소를 채웁니다. 여섯 인증 열을 제거하므로 기존 로그인 정보는 사라집니다. 다시 적용하면 보존한 행은 비활성 상태이고 초기 관리자가 새로 생깁니다. `0001`에서 `base`로 되돌리면 테이블 자체가 삭제됩니다.
