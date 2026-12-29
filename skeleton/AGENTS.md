# {{PROJECT_NAME}} 개발 지침

작업 폴더는 `{{FOLDER_NAME}}`입니다. [실행 방법](README.md)과 [구현 계획](PLAN.md)을 확인하고 선택한 구성에 필요한 변경만 적용하세요. 개발 포트는 프론트엔드 {{FRONTEND_PORT}}, 백엔드 {{BACKEND_PORT}}입니다.

- 프론트엔드가 있으면 `frontend`에서 `pnpm.cmd lint`와 `pnpm.cmd build`를 실행하세요. 선택한 화면의 경로와 모바일 메뉴를 함께 확인하세요.
- 백엔드가 있으면 `backend`에서 `.\.venv\Scripts\python.exe -m pip check`와 `.\.venv\Scripts\python.exe -m unittest discover -s tests -v`를 실행하세요.
- 스키마 변경은 [DB 설정](docs/DATABASE.md)을 따릅니다. 대상 DB가 `{{DATABASE_NAME}}`인지 확인하고 승인 없이 다른 DB에 접속하거나 데이터를 삭제하지 마세요.
- 관리자 전용 API에는 `app.auth.require_admin`을 적용하세요. 비활성 계정, 최초 비밀번호 변경 전 접근, 변경 후 이전 토큰 거부를 테스트하세요.
- `users.password`에는 bcrypt 해시만 저장하세요. 로컬 환경 파일, 비밀번호, 해시, 토큰과 프로젝트별 `SECRET_KEY`를 프론트엔드, 로그, 커밋에 남기지 마세요.
- [검증 양식](docs/BACKEND_VERIFICATION.md)에 실행한 명령과 결과, 미확인 항목을 기록하세요.
