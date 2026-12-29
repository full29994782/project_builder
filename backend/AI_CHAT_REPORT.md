# 대화형 화면 편집 백엔드 검증

2026년 12월 17일, Builder 백엔드 49개와 임시 생성 앱 백엔드 9개 테스트가 모두 통과했다. 변경 전에는 Builder 테스트 38개가 통과했으나 새 대화 경로는 HTTP 404를 반환했고, 생성 API는 `screens`가 포함된 요청을 거부했다. 같은 요청을 새 테스트에서 다시 확인했다.

## 제한과 동작 비교

| 항목 | 기존 `POST /api/ai/screen` | 새 `POST /api/ai/chat` |
| --- | --- | --- |
| 사용자 입력 | `instruction` 1~500자, 탭과 줄바꿈 거부 | 공백뿐인 요청 거부. 여러 줄, 탭, 복합 요청 허용. 글자·줄·항목 수를 잘라내지 않음 |
| 서버 보호 | 별도 본문 바이트 제한 없음 | 현재 화면과 직전 대화를 포함한 전체 HTTP 본문 최대 8 MiB. 분할 전송도 합산 |
| 편집 대상 | 공통 홈 6개 설정 중 선택한 필드 | 한 역할의 전체 화면, 메뉴 순서, 활성 페이지와 4종 블록 |
| 홈 제목과 인사말 | 각각 24자, 50자 | 기존 표시 규칙 유지 |
| 직전 대화 | 없음 | `previous`에 직전 요청과 결과 요약 한 쌍. 현재 화면을 우선 |
| 모델 출력 | `max_output_tokens` 384, GPT-5·6 계열 2,048 | 별도 토큰 상한을 설정하지 않음. 모델 자체 한도와 응답 잘림은 오류로 구분 |
| 시간 제한 | 모델 조회 8초, 생성 25초 | 모델 조회 8초, 생성 180초. 각 연결은 최대 5초 |
| 혼합 요청 | 가능한 항목만 변경하는 `partial` 허용 | 일부라도 지원하지 못하면 전체 거부. 검증된 전체 화면과 요약만 성공으로 반환 |
| 중복 방지 | 프로세스당 한 번에 한 요청 | 두 편집 경로가 같은 잠금을 사용. 진행 중 전송은 409, 자동 재시도 없음 |
| 프로젝트 생성 | 공통 홈 설정만 저장 | 선택한 역할별 화면을 추가로 저장. 기존 요청은 그대로 지원 |

## 대화 계약

`POST /api/ai/chat`은 JSON 본문을 받는다. 첫 요청 예시는 다음과 같다.

```json
{
  "role": "user",
  "request": "프로필을 숨기고 공지사항 페이지를 만들어 줘.",
  "previous": null,
  "screen": {
    "title": "홈", "greeting": "안녕하세요,",
    "showGreeting": true, "showEmpty": true, "showProfile": true, "collapsed": false,
    "activePageId": "home",
    "pages": [{ "id": "home", "title": "홈", "menuLabel": "홈", "blocks": [] }]
  }
}
```

- `role`은 `user` 또는 `admin`이다. `model`은 생략하면 서버 기본값을 사용한다. 명시하면 지원 목록과 계정 접근 여부를 확인하고 임의로 대체하지 않는다. 기존 `GET /api/ai/models`와 `?check=true`를 유지했다.
- 후속 요청은 같은 역할의 최신 `screen`과 `previous: {request, summary}`를 보낸다. 대화는 서버에 저장하지 않는다. 실제 모델에는 화면, 역할, 요청, 직전 대화만 데이터로 전달하며 `store=false`를 지정한다. 도구 호출이나 코드 실행 기능은 없다.
- 페이지 배열 순서가 메뉴 순서다. `home`과 `activePageId`가 가리키는 페이지가 있어야 한다. 홈 페이지 제목과 화면의 `title`은 같아야 한다. 페이지 ID는 내부 식별자이고 페이지끼리 중복될 수 없다. 블록 ID도 화면 전체에서 중복될 수 없다.
- 모든 블록은 문자열 `id`, `type`, `text`, `targetPageId`와 문자열 배열 `items`, `columns`, 문자열의 이차원 배열 `rows`를 갖는다. 사용하지 않는 값은 빈 문자열이나 빈 배열이다. `text`는 문구, `list`는 항목, `table`은 하나 이상의 열과 열 수에 맞는 행, `button`은 같은 화면의 페이지 ID 또는 비활성을 뜻하는 빈 대상을 사용한다.
- 입력과 모델 결과 모두 알 수 없는 필드와 잘못된 타입을 거부한다. 모델 결과의 중복 JSON 키와 민감한 문자열도 차단한다. 페이지와 블록 값은 일반 데이터로만 저장한다.
- HTTP 200 응답은 `{screen, summary, model, usage, rate_limit?}`이다. `usage`는 `input_tokens`, `output_tokens`, `total_tokens`를 담고 유효한 사용량이 없으면 `null`이다. 검증된 한도 헤더가 있으면 `rate_limit`에 `limit_tokens`, `remaining_tokens`, `reset_at_ms`를 넣는다. 오류 응답도 실제 사용량이 확인되면 모델과 사용량을 포함한다.

### 오류 코드

대화 오류는 `code`와 한국어 `message`를 반환하며 `screen`을 포함하지 않는다. 기존 로컬 출처 검사에서 차단하는 HTTP 403은 공통 오류 형식을 유지한다.

| HTTP | 코드 | 의미 |
| --- | --- | --- |
| 409 | `busy`, `model_unavailable` | 처리 중인 요청이 있음, 선택한 모델 접근 불가 |
| 413 | `too_large` | 서버의 본문 크기 한도 초과 |
| 422 | `invalid_request`, `sensitive` | 요청 형식 오류, 민감 정보나 허용하지 않는 제어 문자 |
| 422 | `unsupported`, `context_length_exceeded` | 요청 전체를 지원하지 못함, 모델 입력 한도 초과 |
| 422 / 503 | `model_unsupported` | 지정한 모델 또는 서버 기본 모델 미지원 |
| 429 | `limit` | 공급자 호출 빈도 또는 사용량 한도 초과 |
| 502 | `auth`, `models_invalid`, `provider` | 공급자 인증 실패, 목록 형식 오류, 기타 공급자 오류 |
| 502 | `refused`, `incomplete`, `invalid` | 모델 거절, 응답 잘림, 출력 형식이나 화면 검증 실패 |
| 503 | `no_key`, `config` | 서버 키 누락, 서버 설정 오류 |
| 504 | `timeout` | 모델 조회나 응답 시간 초과 |

## 프로젝트 생성

[생성 API](PROJECT_GENERATOR_REPORT.md)의 검증·생성·재시도는 기존 6필드 `screen`을 유지한다. 선택 필드 `screens`를 보낼 때는 `user`와 `admin`에 위와 같은 전체 화면을 모두 보낸다. 두 화면을 검증한 후 `include_user`와 `include_admin`으로 선택한 역할만 `frontend/src/generated.json`의 최상위 `screens`에 기록한다. `screens`를 생략하면 기존 네 필드만 기록한다. 재시도는 화면을 포함한 동일 설정에서만 허용된다. 생성 앱에는 모델, 대화 이력, 사용량, 공급자 설정과 호출 코드를 복사하지 않는다.

## 모의 모델 실행

저장소 루트에서 새 PowerShell 세션으로 시작한다. 기본값은 꺼짐이며 서버 프로세스의 `OPENAI_MOCK` 값이 정확히 `1`일 때만 켜진다. 이 모드에서는 실제 환경 파일이나 키를 조회하지 않고 모델 목록과 응답을 로컬에서 만든다.

```powershell
Set-Location backend
$env:OPENAI_MOCK = '1'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

첫 줄에 아래 명령 하나를 입력한다. 추가 줄을 함께 전송할 수 있다. 응답에 표시되는 입력 120, 출력 40, 합계 160 및 호출 한도는 표시 검사용 예시다.

| 입력 | 결과 |
| --- | --- |
| `모의:페이지` | 초기 화면에서 공지사항 페이지와 4종 블록을 만들고 프로필을 숨김 |
| `모의:후속` | 위 결과와 직전 대화가 있을 때 운영 시간 표에 주말 행 추가 |
| `모의:지연` | 3초 후 페이지 생성. 대기 중 한 번 더 보내면 `busy` |
| `모의:지원불가` 또는 미정의 명령 | `unsupported` |
| `모의:오류` | 홈이 없는 결과를 검증 단계에서 거부하고 `invalid` 반환 |
| `모의:입력초과`, `모의:한도`, `모의:잘림` | 각각 `context_length_exceeded`, `limit`, `incomplete` |

검사 후 Ctrl+C로 서버를 종료한다. 같은 셸에서 `Remove-Item Env:OPENAI_MOCK`을 실행하면 다음 시작부터 기본 동작으로 돌아간다.

## 실행 결과와 남은 범위

| 실행 위치 | 명령 또는 조작 | 결과 |
| --- | --- | --- |
| `backend` | `.\.venv\Scripts\python.exe -m pip check` | 의존성 충돌 없음 |
| `backend` | `.\.venv\Scripts\python.exe -m unittest discover -s tests -v` | 49개 통과. 1,000줄 이상의 요청, 1,200개 목록 항목, 후속 요청, 잘못된 모델 출력과 역할별 생성·재시도 포함 |
| `backend` | `.\.venv\Scripts\python.exe -m tests.verify_generator` | 15단계, 모의 DB 연결 실패 후 재시도 성공, 중복 폴더 거부, 기존 생성 형식 확인 |
| `backend` | 임시 포트 Uvicorn에서 모의 요청 전송 | 두 상태 경로와 모델 목록 200, 동시 요청 409, 후속 표 편집 성공, 오류 응답에 화면 없음 |
| 임시 생성 앱의 `backend` | 별도 가상환경에서 `python -m pip install -r requirements.txt`, `python -m pip check`, `python -m unittest discover -s tests -v` | 의존성 충돌 없음, 인증·상태·오프라인 리비전 9개 통과. 설치 전 생성 파일에서 공급자 이름, 호출 경로와 모델 접두어 0건 |

실제 키와 유료 모델, 실제 PostgreSQL 및 기존 생성 프로젝트를 사용하지 않았다. 모델이 자연어 요청의 의미를 정확히 해석하는지는 모의 검사로 판단할 수 없다. 서버 잠금은 같은 프로세스의 동시 요청을 차단한다. 응답 도착 시점의 편집 대상 확인과 되돌리기는 편집기가 담당한다. 화면과 브라우저 검증은 이 백엔드 검사에 포함하지 않았다.

## 변경 파일

- [API와 오류 메시지](app/api/ai.py), [본문 제한과 검증 오류 처리](app/main.py), [화면과 생성 요청 스키마](app/config.py)
- [모델 요청과 결과 검증](app/services/ai.py), [모의 모델](app/services/mock_ai.py), [생성 데이터 저장](app/services/template_renderer.py)
- [기존 모델 검사 공통 처리](tests/test_ai.py), [대화 검사](tests/test_chat.py), [생성 검사](tests/test_generator.py)
- 이 보고서, [생성 API 보고서](PROJECT_GENERATOR_REPORT.md), [생성 앱 화면 안내](../skeleton/DESIGN.md)
