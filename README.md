> 📦 **Archived 2026-05-03** — Tier 3-B (CSAT 문항 생성기 lineage)
> **시도 단계**: Claude Code + VS Code 첫 시도 (2025-12-27)
> **재사용 가능 자산**: TDP/CB/DS 개념 정립. Google Sheets DB. EBS-demo의 criteria-engine 설계에 개념 영향
> **현재 코어**: [EBS-demo](https://github.com/smilepat/EBS-demo) (Next.js 16 + Firestore + criteria-engine)
> **Unarchive**: `gh repo unarchive smilepat/<name>`

---
# CSAT Item Generation System (수능 영어 문항 생성 시스템)

Google Sheets를 "DB"로 사용하는 수능 영어 문항 자동 생성 웹앱입니다.

## 아키텍처

```
요청 → TDP 프리셋 로드 → Blueprint(CB) 생성 → Generator A~F → Rule Check → LLM Verify → Difficulty Audit → 저장
                                    ↑                                                            |
                                    └──────────────── 실패 시 해당 단계로 재시도 ──────────────────┘
```

### 핵심 개념

- **TDP (Text Difficulty Profile)**: 텍스트 난이도 프로필 (단어 수, 문장당 단어 수, 절 수 등)
- **CB (Cognitive Blueprint)**: 인지적 난이도 설계 (추론 깊이, 단서 두드러짐, 오답 그럴듯함 등)
- **DS (Difficulty Score)**: 종합 난이도 점수

## 설치

```bash
cd csat-itemgen/server
npm install
```

## 환경 설정

1. `.env.example`을 `.env`로 복사
2. Google Cloud Console에서 Service Account 생성
3. Sheets API 활성화
4. Service Account에 스프레드시트 편집 권한 부여
5. `.env` 파일에 인증 정보 입력

```env
GOOGLE_SERVICE_ACCOUNT_EMAIL=your-account@project.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
SPREADSHEET_ID=your-spreadsheet-id
ANTHROPIC_API_KEY=your-api-key
PORT=3000
```

## Google Sheets 설정

스프레드시트에 다음 6개의 시트를 생성하세요:

### 1. ITEM_REQUEST
| 컬럼 | 설명 |
|------|------|
| request_id | 요청 ID (UUID) |
| p_no | 문항 번호 (P1~P45) |
| section | LC/RC |
| set_id | 세트 ID |
| target_ds_min | 목표 난이도 최소 |
| target_ds_max | 목표 난이도 최대 |
| tdp_profile_id | TDP 프로필 ID |
| topic | 주제 |
| constraints_json | 제약조건 JSON |
| status | QUEUED/RUNNING/DONE/FAIL |
| attempt_count | 시도 횟수 |
| last_error_code | 마지막 오류 코드 |
| last_error_msg | 마지막 오류 메시지 |
| created_at | 생성일시 |
| updated_at | 수정일시 |

### 2. TDP_PRESETS
| 컬럼 | 설명 |
|------|------|
| profile_id | 프로필 ID |
| wc_min, wc_max | 단어 수 범위 |
| wps_min, wps_max | 문장당 단어 수 범위 |
| cps_min, cps_max | 문장당 절 수 범위 |
| ar_min, ar_max | 추상도 범위 |
| ldr_high_min/max | 고급 어휘 비율 |
| ldr_mid_min/max | 중급 어휘 비율 |
| ldr_low_min/max | 기초 어휘 비율 |
| idens_level | 아이디어 밀도 (LOW/MID/HIGH) |

예시 데이터:
```
profile_id, wc_min, wc_max, wps_min, wps_max, cps_min, cps_max, ar_min, ar_max, ldr_high_min, ldr_high_max, ldr_mid_min, ldr_mid_max, ldr_low_min, ldr_low_max, idens_level
TDP_SHORT_EASY, 80, 120, 12, 18, 1.2, 2.0, 0.1, 0.2, 0.05, 0.15, 0.3, 0.5, 0.4, 0.6, LOW
TDP_SHORT_MID, 100, 150, 15, 22, 1.5, 2.5, 0.15, 0.25, 0.1, 0.2, 0.35, 0.5, 0.35, 0.5, MID
TDP_MID_MID, 150, 200, 18, 25, 1.8, 2.8, 0.18, 0.28, 0.12, 0.22, 0.38, 0.52, 0.3, 0.45, MID
TDP_MID_HIGH, 180, 230, 20, 28, 2.0, 3.0, 0.2, 0.3, 0.15, 0.25, 0.4, 0.55, 0.25, 0.4, MID
TDP_LONG_MID, 220, 280, 22, 30, 2.2, 3.2, 0.22, 0.32, 0.18, 0.28, 0.4, 0.55, 0.22, 0.38, MID
TDP_LONG_HIGH, 250, 320, 24, 32, 2.5, 3.5, 0.25, 0.35, 0.2, 0.3, 0.42, 0.58, 0.2, 0.35, HIGH
TDP_LONG_HARD, 280, 350, 26, 35, 2.8, 4.0, 0.28, 0.4, 0.22, 0.35, 0.45, 0.6, 0.15, 0.3, HIGH
```

### 3. BLUEPRINT
| 컬럼 | 설명 |
|------|------|
| request_id | 요청 ID |
| id, cp, idp, ex, dp, osd, nl, itl | 인지 난이도 파라미터 |
| ds_total | 총 난이도 점수 |
| reasoning_pattern | 추론 패턴 |
| forbidden_patterns | 금지 패턴 |
| created_at | 생성일시 |

### 4. ITEM_OUTPUT
| 컬럼 | 설명 |
|------|------|
| request_id | 요청 ID |
| item_json | 문항 JSON |
| passage_text | 지문 텍스트 |
| status | PASS/FAIL |
| created_at | 생성일시 |

### 5. LOGS
| 컬럼 | 설명 |
|------|------|
| request_id | 요청 ID |
| step | 파이프라인 단계 |
| attempt_no | 시도 번호 |
| error_code | 오류 코드 |
| error_msg | 오류 메시지 |
| raw_snippet | 원본 스니펫 |
| ts | 타임스탬프 |

### 6. METRICS
| 컬럼 | 설명 |
|------|------|
| request_id | 요청 ID |
| wc, wps_avg, cps_avg, ar | TDP 실측값 |
| ldr_high, ldr_mid, ldr_low | 어휘 수준 비율 |
| idens_level | 아이디어 밀도 |
| ds_re_scored | 재평가 난이도 |
| tdp_pass, cb_pass | 통과 여부 |
| total_llm_calls | LLM 호출 횟수 |
| total_tokens | 토큰 사용량 |
| final_result | 최종 결과 |

## 실행

```bash
# 개발 모드
npm run dev

# 프로덕션 빌드 및 실행
npm run build
npm start
```

## API 엔드포인트

| 메서드 | 경로 | 설명 |
|--------|------|------|
| GET | /api/health | 헬스체크 |
| POST | /api/requests | 새 요청 생성 |
| GET | /api/requests | 모든 요청 조회 |
| GET | /api/requests/:id | 특정 요청 조회 |
| POST | /api/run-one | 다음 대기 요청 실행 |
| POST | /api/run/:id | 특정 요청 실행 |
| GET | /api/items | 생성된 문항 조회 |
| GET | /api/items/:id | 특정 문항 조회 |
| GET | /api/logs/:id | 로그 조회 |
| GET | /api/metrics | 메트릭스 조회 |
| GET | /api/stats/errors | 오류 통계 |
| GET | /api/stats/success-rate | 성공률 통계 |

## 웹 UI

`web/index.html`을 브라우저에서 열거나 정적 서버로 제공하세요.

```bash
# 예: Python의 간단한 HTTP 서버
cd web
python -m http.server 8080
```

## 오류 코드

| 코드 | 설명 | 재시도 단계 |
|------|------|------------|
| FAIL_JSON_SCHEMA | JSON 스키마 오류 | Generator F |
| FAIL_OPTION_COUNT | 옵션 개수 오류 | Generator D |
| FAIL_MARKER_REGEX | 마커 정규식 오류 | Generator C |
| FAIL_TDP_WC | 단어 수 범위 초과 | Generator B |
| FAIL_TDP_WPS | 문장당 단어 수 초과 | Generator B |
| FAIL_DUPLICATE_ANSWER | 중복 답 | Generator D |
| FAIL_WEAK_DISTRACTOR | 오답 매력도 부족 | Generator D |
| FAIL_ANSWER_NOT_UNIQUE | 정답 유일성 위반 | Generator D |
| FAIL_DS_MISMATCH | 난이도 불일치 | Generator D |
| FAIL_BLUEPRINT_INVALID | Blueprint 오류 | Blueprint |

## 문항 번호별 기본값

| P번호 | DS 범위 | TDP 프로필 |
|-------|---------|-----------|
| P1~P5 | 5~9 | TDP_SHORT_EASY/MID |
| P18~P30 | 8~12 | TDP_MID_MID/HIGH |
| P31~P40 | 10~14 | TDP_LONG_MID/HIGH |
| P41~P45 | 12~16 | TDP_LONG_HARD |

## 개선 루프

1. LOGS에서 상위 오류 코드 분석
2. 원인별 분류 (프롬프트/규칙/프리셋)
3. 우선순위에 따라 수정
4. A/B 테스트로 검증
5. Metrics 기반 지속적 개선

## 라이센스

MIT
