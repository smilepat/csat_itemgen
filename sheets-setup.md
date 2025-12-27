# Google Sheets 설정 가이드

이 문서는 CSAT Item Generator 시스템에서 사용하는 Google Sheets 데이터베이스 설정 방법을 설명합니다.

## 목차

1. [Google Cloud 프로젝트 설정](#1-google-cloud-프로젝트-설정)
2. [Google Sheets API 활성화](#2-google-sheets-api-활성화)
3. [Service Account 생성](#3-service-account-생성)
4. [스프레드시트 생성 및 공유](#4-스프레드시트-생성-및-공유)
5. [시트 구조 설정](#5-시트-구조-설정)
6. [초기 데이터 입력](#6-초기-데이터-입력)
7. [환경 변수 설정](#7-환경-변수-설정)
8. [연결 테스트](#8-연결-테스트)
9. [문제 해결](#9-문제-해결)

---

## 1. Google Cloud 프로젝트 설정

1. [Google Cloud Console](https://console.cloud.google.com)에 접속합니다.
2. 상단의 프로젝트 선택 드롭다운을 클릭합니다.
3. "새 프로젝트"를 클릭합니다.
4. 프로젝트 이름 입력 (예: `csat-item-generator`)
5. "만들기" 클릭 후 프로젝트 생성 완료까지 대기합니다.
6. 생성된 프로젝트가 선택되어 있는지 확인합니다.

---

## 2. Google Sheets API 활성화

1. 좌측 메뉴에서 **APIs & Services** > **Library** 클릭
2. 검색창에 "Google Sheets API" 입력
3. "Google Sheets API" 선택
4. **"ENABLE"** 버튼 클릭
5. API가 활성화될 때까지 대기 (약 10초)

---

## 3. Service Account 생성

### 3.1 Service Account 만들기

1. **APIs & Services** > **Credentials** 클릭
2. 상단의 **"+ CREATE CREDENTIALS"** 클릭
3. **"Service account"** 선택
4. Service account 이름 입력 (예: `sheets-accessor`)
5. "CREATE AND CONTINUE" 클릭
6. Role 선택 단계는 건너뛰기 ("CONTINUE" 클릭)
7. "DONE" 클릭

### 3.2 JSON 키 파일 생성

1. 방금 생성한 Service Account를 클릭
2. **"KEYS"** 탭 클릭
3. **"ADD KEY"** > **"Create new key"** 클릭
4. Key type: **JSON** 선택
5. **"CREATE"** 클릭
6. JSON 파일이 자동으로 다운로드됩니다.
7. **이 파일을 안전하게 보관하세요!** (프로젝트 폴더에 포함하지 마세요)

### 3.3 Service Account 이메일 확인

다운로드한 JSON 파일을 열면 다음과 같은 형식입니다:

```json
{
  "type": "service_account",
  "project_id": "your-project-id",
  "private_key_id": "...",
  "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",
  "client_email": "sheets-accessor@your-project-id.iam.gserviceaccount.com",
  "client_id": "...",
  ...
}
```

`client_email` 값을 메모해 두세요. 이 이메일을 스프레드시트에 공유해야 합니다.

---

## 4. 스프레드시트 생성 및 공유

### 4.1 새 스프레드시트 생성

1. [Google Sheets](https://sheets.google.com)에 접속
2. **"+ 새 스프레드시트 시작"** 클릭
3. 제목을 "CSAT Item Generator DB"로 변경

### 4.2 스프레드시트 ID 확인

URL에서 스프레드시트 ID를 확인합니다:

```
https://docs.google.com/spreadsheets/d/[이 부분이 SPREADSHEET_ID]/edit
```

예: `1aBcDeFgHiJkLmNoPqRsTuVwXyZ1234567890`

### 4.3 Service Account에 공유

1. 스프레드시트 우측 상단의 **"공유"** 버튼 클릭
2. Service Account 이메일 입력 (예: `sheets-accessor@your-project-id.iam.gserviceaccount.com`)
3. 권한을 **"편집자"**로 설정
4. "알림 전송" 체크 해제 (선택사항)
5. **"공유"** 클릭

---

## 5. 시트 구조 설정

### 5.1 시트 탭 생성

스프레드시트에 다음 **6개의 시트**를 생성합니다 (정확한 이름 사용):

1. `ITEM_REQUEST` - 문항 생성 요청
2. `TDP_PRESETS` - 텍스트 난이도 프로필 설정
3. `BLUEPRINT` - 인지 청사진
4. `ITEM_OUTPUT` - 생성된 문항 결과
5. `LOGS` - 파이프라인 실행 로그
6. `METRICS` - 품질 측정 지표

**시트 생성 방법:**
- 하단의 "+" 버튼을 클릭하여 새 시트 추가
- 시트 탭을 더블클릭하여 이름 변경

### 5.2 각 시트의 헤더 설정

**중요:** 각 시트의 1행(A1부터)에 헤더를 정확히 입력하세요. 탭으로 구분된 값을 복사하여 A1 셀에 붙여넣으면 됩니다.

---

### ITEM_REQUEST 시트

**목적:** 문항 생성 요청을 저장하고 상태를 추적합니다.

| 열 | 컬럼명 | 데이터 타입 | 설명 |
|----|--------|-------------|------|
| A | request_id | string | 고유 요청 ID (예: REQ_001) |
| B | p_no | string | 문항 유형 (P1~P45) |
| C | section | string | LC (듣기) 또는 RC (읽기) |
| D | set_id | string | 세트 ID (연계 문항용) |
| E | target_ds_min | number | 목표 난이도 최소값 (1~40) |
| F | target_ds_max | number | 목표 난이도 최대값 (1~40) |
| G | tdp_profile_id | string | TDP 프리셋 ID |
| H | topic | string | 지문 주제/도메인 |
| I | constraints_json | string | 추가 제약조건 (JSON) |
| J | status | string | QUEUED/RUNNING/DONE/FAIL |
| K | attempt_count | number | 시도 횟수 |
| L | last_error_code | string | 마지막 오류 코드 |
| M | last_error_msg | string | 마지막 오류 메시지 |
| N | created_at | datetime | 생성 시간 |
| O | updated_at | datetime | 수정 시간 |

**헤더 (A1에 복사):**
```
request_id	p_no	section	set_id	target_ds_min	target_ds_max	tdp_profile_id	topic	constraints_json	status	attempt_count	last_error_code	last_error_msg	created_at	updated_at
```

---

### TDP_PRESETS 시트

**목적:** 텍스트 난이도 프로필(Text Difficulty Profile) 설정값을 저장합니다.

| 열 | 컬럼명 | 데이터 타입 | 설명 |
|----|--------|-------------|------|
| A | profile_id | string | 프로필 고유 ID |
| B | wc_min | number | 최소 단어 수 |
| C | wc_max | number | 최대 단어 수 |
| D | wps_min | number | 문장당 최소 단어 수 |
| E | wps_max | number | 문장당 최대 단어 수 |
| F | cps_min | number | 문장당 최소 절 수 |
| G | cps_max | number | 문장당 최대 절 수 |
| H | ar_min | number | 최소 추상어 비율 |
| I | ar_max | number | 최대 추상어 비율 |
| J | ldr_high_min | number | 고급 어휘 최소 비율 |
| K | ldr_high_max | number | 고급 어휘 최대 비율 |
| L | ldr_mid_min | number | 중급 어휘 최소 비율 |
| M | ldr_mid_max | number | 중급 어휘 최대 비율 |
| N | ldr_low_min | number | 기초 어휘 최소 비율 |
| O | ldr_low_max | number | 기초 어휘 최대 비율 |
| P | idens_level | string | 아이디어 밀도 (LOW/MID/HIGH) |

**헤더 (A1에 복사):**
```
profile_id	wc_min	wc_max	wps_min	wps_max	cps_min	cps_max	ar_min	ar_max	ldr_high_min	ldr_high_max	ldr_mid_min	ldr_mid_max	ldr_low_min	ldr_low_max	idens_level
```

---

### BLUEPRINT 시트

**목적:** 인지 청사진(Cognitive Blueprint)과 난이도 점수(DS) 정보를 저장합니다.

| 열 | 컬럼명 | 데이터 타입 | 설명 |
|----|--------|-------------|------|
| A | request_id | string | 연결된 요청 ID |
| B | id | number | 추론 깊이 (Inference Depth, 1~5) |
| C | cp | number | 단서 현저성 (Clue Prominence, 1~5) |
| D | idp | number | 선택지 변별력 (Inter-option Discrimination Power, 1~5) |
| E | ex | number | 명시성 (Explicitness, 1~5) |
| F | dp | number | 오답 그럴듯함 (Distractor Plausibility, 1~5) |
| G | osd | number | 선택지 의미 거리 (Option Semantic Distance, 1~5) |
| H | nl | number | 부정어 부담 (Negation Load, 0~3) |
| I | itl | number | 추론 유형 부담 (Inference Type Load, 1~5) |
| J | ds_total | number | 총 난이도 점수 (가중 합계) |
| K | reasoning_pattern | string | 추론 패턴 설명 |
| L | forbidden_patterns | string | 금지된 패턴 목록 (JSON) |
| M | created_at | datetime | 생성 시간 |

**헤더 (A1에 복사):**
```
request_id	id	cp	idp	ex	dp	osd	nl	itl	ds_total	reasoning_pattern	forbidden_patterns	created_at
```

---

### ITEM_OUTPUT 시트

**목적:** 생성된 최종 문항을 저장합니다.

| 열 | 컬럼명 | 데이터 타입 | 설명 |
|----|--------|-------------|------|
| A | request_id | string | 연결된 요청 ID |
| B | item_json | string | 전체 문항 데이터 (JSON) |
| C | passage_text | string | 지문 텍스트 (별도 저장) |
| D | status | string | 저장 상태 |
| E | created_at | datetime | 생성 시간 |

**헤더 (A1에 복사):**
```
request_id	item_json	passage_text	status	created_at
```

**item_json 형식 예시:**
```json
{
  "p_no": "P20",
  "section": "RC",
  "passage": "The development of renewable energy...",
  "question": "What is the main idea of the passage?",
  "options": [
    "Renewable energy is expensive",
    "Solar power is the best option",
    "Renewable energy development is essential for sustainability",
    "Government policies are effective",
    "Technology advances slowly"
  ],
  "correct_answer": "3"
}
```

---

### LOGS 시트

**목적:** 파이프라인 실행 로그를 기록합니다.

| 열 | 컬럼명 | 데이터 타입 | 설명 |
|----|--------|-------------|------|
| A | request_id | string | 연결된 요청 ID |
| B | step_id | string | 파이프라인 단계 (S00, S10, S20, S30A~F, S40, S50, S60, S70) |
| C | attempt_no | number | 해당 단계 시도 횟수 |
| D | error_code | string | 오류 코드 (성공 시 빈값) |
| E | error_msg | string | 오류 메시지 |
| F | raw_snippet | string | LLM 원본 응답 일부 (디버깅용) |
| G | ts | datetime | 타임스탬프 |

**헤더 (A1에 복사):**
```
request_id	step_id	attempt_no	error_code	error_msg	raw_snippet	ts
```

**파이프라인 단계 코드:**
| 단계 | 설명 |
|------|------|
| S00 | 요청 수신 |
| S10 | TDP 선택 |
| S20 | 청사진 생성 |
| S30A | 지문 생성 |
| S30B | 정답 생성 |
| S30C | 오답 생성 |
| S30D | 질문 생성 |
| S30E | 선택지 조합 |
| S30F | 옵션 셔플 |
| S40 | 규칙 검사 |
| S50 | LLM 검증 |
| S60 | 난이도 감사 |
| S70 | 최종 저장 |

---

### METRICS 시트

**목적:** 생성된 문항의 품질 측정 지표를 저장합니다.

| 열 | 컬럼명 | 데이터 타입 | 설명 |
|----|--------|-------------|------|
| A | request_id | string | 연결된 요청 ID |
| B | wc | number | 실제 단어 수 |
| C | wps_avg | number | 평균 문장당 단어 수 |
| D | cps_avg | number | 평균 문장당 절 수 |
| E | ar | number | 추상어 비율 |
| F | ldr_high | number | 고급 어휘 비율 |
| G | ldr_mid | number | 중급 어휘 비율 |
| H | ldr_low | number | 기초 어휘 비율 |
| I | idens_level | string | 아이디어 밀도 수준 |
| J | ds_re_scored | number | 재평가된 난이도 점수 |
| K | tdp_pass | boolean | TDP 검증 통과 여부 |
| L | cb_pass | boolean | CB 검증 통과 여부 |
| M | total_llm_calls | number | 총 LLM 호출 횟수 |
| N | total_tokens | number | 총 사용 토큰 수 |
| O | final_result | string | 최종 결과 (PASS/FAIL) |

**헤더 (A1에 복사):**
```
request_id	wc	wps_avg	cps_avg	ar	ldr_high	ldr_mid	ldr_low	idens_level	ds_re_scored	tdp_pass	cb_pass	total_llm_calls	total_tokens	final_result
```

---

## 6. 초기 데이터 입력

### TDP_PRESETS 초기 데이터

TDP_PRESETS 시트의 2행부터 다음 데이터를 입력하세요:

| profile_id | wc_min | wc_max | wps_min | wps_max | cps_min | cps_max | ar_min | ar_max | ldr_high_min | ldr_high_max | ldr_mid_min | ldr_mid_max | ldr_low_min | ldr_low_max | idens_level |
|------------|--------|--------|---------|---------|---------|---------|--------|--------|--------------|--------------|-------------|-------------|-------------|-------------|-------------|
| TDP_SHORT_EASY | 80 | 120 | 12 | 18 | 1.2 | 2.0 | 0.1 | 0.2 | 0.05 | 0.15 | 0.3 | 0.5 | 0.4 | 0.6 | LOW |
| TDP_SHORT_MID | 100 | 150 | 15 | 22 | 1.5 | 2.5 | 0.15 | 0.25 | 0.1 | 0.2 | 0.35 | 0.5 | 0.35 | 0.5 | MID |
| TDP_MID_MID | 150 | 200 | 18 | 25 | 1.8 | 2.8 | 0.18 | 0.28 | 0.12 | 0.22 | 0.38 | 0.52 | 0.3 | 0.45 | MID |
| TDP_MID_HIGH | 180 | 230 | 20 | 28 | 2.0 | 3.0 | 0.2 | 0.3 | 0.15 | 0.25 | 0.4 | 0.55 | 0.25 | 0.4 | MID |
| TDP_LONG_MID | 220 | 280 | 22 | 30 | 2.2 | 3.2 | 0.22 | 0.32 | 0.18 | 0.28 | 0.4 | 0.55 | 0.22 | 0.38 | MID |
| TDP_LONG_HIGH | 250 | 320 | 24 | 32 | 2.5 | 3.5 | 0.25 | 0.35 | 0.2 | 0.3 | 0.42 | 0.58 | 0.2 | 0.35 | HIGH |
| TDP_LONG_HARD | 280 | 350 | 26 | 35 | 2.8 | 4.0 | 0.28 | 0.4 | 0.22 | 0.35 | 0.45 | 0.6 | 0.15 | 0.3 | HIGH |

**프로필 선택 가이드:**

| 문항 유형 | 권장 프로필 |
|-----------|-------------|
| LC (듣기) P1~P17 | TDP_SHORT_EASY, TDP_SHORT_MID |
| RC (읽기) 단문 P18~P28 | TDP_MID_MID, TDP_MID_HIGH |
| RC (읽기) 장문 P29~P45 | TDP_LONG_MID, TDP_LONG_HIGH, TDP_LONG_HARD |

---

## 7. 환경 변수 설정

프로젝트의 `server/.env` 파일을 생성하고 다음 내용을 입력합니다:

```env
# Google Sheets 설정
GOOGLE_SERVICE_ACCOUNT_EMAIL=your-service-account@your-project-id.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEvgIBADA...(중간 생략)...n-----END PRIVATE KEY-----\n"
SPREADSHEET_ID=1aBcDeFgHiJkLmNoPqRsTuVwXyZ1234567890

# Anthropic API
ANTHROPIC_API_KEY=sk-ant-api03-...

# 서버 설정
PORT=3000
```

### 중요: Private Key 설정 방법

1. 다운로드한 JSON 파일에서 `private_key` 값을 복사합니다.
2. **반드시 큰따옴표로 전체를 감싸세요.**
3. 개행문자(`\n`)는 그대로 유지합니다.

**올바른 예:**
```env
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIE...ABC\nDEF...XYZ\n-----END PRIVATE KEY-----\n"
```

---

## 8. 연결 테스트

### 8.1 서버 시작

```bash
cd csat-itemgen/server
npm install
npm run dev
```

### 8.2 Health Check

브라우저에서 접속하거나 curl 명령어를 사용합니다:

```bash
curl http://localhost:3000/api/health
```

**정상 응답 예시:**
```json
{
  "status": "healthy",
  "sheets": "connected",
  "llm": "ready"
}
```

### 8.3 시트 연결 확인

ITEM_REQUEST 시트에 테스트 데이터를 입력하여 시스템이 정상적으로 읽어오는지 확인합니다.

---

## 9. 문제 해결

### "Permission denied" 오류

**원인:** Service Account에 스프레드시트 접근 권한이 없습니다.

**해결:**
1. 스프레드시트의 "공유" 설정 확인
2. Service Account 이메일이 편집자로 추가되어 있는지 확인
3. 이메일 주소 오타 확인

### "The caller does not have permission" 오류

**원인:** Google Sheets API가 활성화되지 않았습니다.

**해결:**
1. Google Cloud Console > APIs & Services > Library
2. "Google Sheets API"가 활성화(ENABLED)되어 있는지 확인

### "Invalid private key" 오류

**원인:** `.env` 파일의 private key 형식이 잘못되었습니다.

**해결:**
1. 큰따옴표로 전체 키를 감싸세요
2. `\n`이 실제 개행이 아닌 문자열 그대로인지 확인
3. 키의 시작(`-----BEGIN PRIVATE KEY-----`)과 끝(`-----END PRIVATE KEY-----`)이 있는지 확인

### "Spreadsheet not found" 오류

**원인:** SPREADSHEET_ID가 잘못되었습니다.

**해결:**
1. 스프레드시트 URL에서 ID를 다시 복사
2. URL 형식: `https://docs.google.com/spreadsheets/d/[SPREADSHEET_ID]/edit`

### 시트를 찾을 수 없음 오류

**원인:** 시트 이름이 정확하지 않습니다.

**해결:**
1. 시트 탭 이름이 정확히 `ITEM_REQUEST`, `TDP_PRESETS` 등인지 확인
2. 앞뒤 공백이 없는지 확인
3. 대소문자 구분 확인

---

## 데이터 유효성 검사 설정 (선택사항)

데이터 입력 오류를 방지하기 위해 드롭다운을 설정할 수 있습니다.

### ITEM_REQUEST 시트

**status 컬럼 (J열):**
1. J열 전체 선택
2. 메뉴 > 데이터 > 데이터 유효성 검사
3. 조건: "목록에서 선택"
4. 값: `QUEUED, RUNNING, DONE, FAIL`

**section 컬럼 (C열):**
1. C열 전체 선택
2. 데이터 > 데이터 유효성 검사
3. 값: `LC, RC`

**p_no 컬럼 (B열):**
1. B열 전체 선택
2. 데이터 > 데이터 유효성 검사
3. 조건: "맞춤 수식"
4. 수식: `=REGEXMATCH(B2, "^P[1-9][0-9]?$")`

---

## 완료 체크리스트

설정이 완료되면 다음 항목을 확인하세요:

- [ ] Google Cloud 프로젝트 생성됨
- [ ] Google Sheets API 활성화됨
- [ ] Service Account 생성 및 JSON 키 다운로드됨
- [ ] 새 스프레드시트 생성됨
- [ ] Service Account에 편집자 권한 부여됨
- [ ] 6개 시트 탭 생성됨 (ITEM_REQUEST, TDP_PRESETS, BLUEPRINT, ITEM_OUTPUT, LOGS, METRICS)
- [ ] 각 시트에 헤더 행 입력됨
- [ ] TDP_PRESETS에 초기 데이터 입력됨
- [ ] `.env` 파일 설정 완료됨
- [ ] 서버 시작 및 Health Check 성공

설정이 모두 완료되면 시스템을 사용할 준비가 된 것입니다!
