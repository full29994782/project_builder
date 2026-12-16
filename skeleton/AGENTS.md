# {{PROJECT_NAME}} 개발 지침

작업 폴더는 `{{FOLDER_NAME}}`입니다. 먼저 변경 범위와 [실행 방법](README.md)을 확인하고 기존 파일을 보존하세요.

- 프론트엔드가 있으면 `frontend`에서 `pnpm.cmd lint`와 `pnpm.cmd build`를 실행하세요. 선택한 화면의 경로와 모바일 메뉴를 함께 확인하세요.
- 백엔드가 있으면 `backend`에서 `.\.venv\Scripts\python.exe -m pip check`와 `.\.venv\Scripts\python.exe -m unittest discover -s tests -v`를 실행하세요.
- 스키마 변경은 [DB 설정](docs/DATABASE.md)을 따릅니다. 대상 DB가 `{{DATABASE_NAME}}`인지 확인하고 승인 없이 다른 DB에 접속하거나 데이터를 삭제하지 마세요.
- 로컬 환경 파일과 비밀번호는 공유하거나 커밋하지 마세요. 검증 명령, 결과, 미확인 항목을 기록하세요.
