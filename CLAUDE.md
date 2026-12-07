# 대고 일품타 — 작업 인수인계 (CLAUDE.md)

**대품타**(대전고 학생용 공부 웹앱, PWA + 안드로이드 APK. 처음 이름은 "대고 일품타", 2026-11-06 사용자 요청으로 "대품타"로 바꿈 — 화면·manifest·안드로이드 앱 이름 모두). 야간자습 시간을 기록하고, 과목별로 겨루고, 단어(워마)를 외운다.
이 파일만 읽고 바로 이어서 작업할 수 있게 정리했다. 화면별 설명은 `README.md`, 원래 기획은 사용자가 준 상세 구현 계획서(PDF, 저장소에 없음)를 따랐다.

Next.js 16 주의사항(학습 데이터와 다름 — 코드 쓰기 전에 `node_modules/next/dist/docs/` 확인): @AGENTS.md

---

## 1. 기술 구성과 배포

| 구분 | 내용 |
|---|---|
| 프론트·서버 | Next.js 16.4.6 App Router, React 19, TypeScript, Tailwind CSS v4, lucide-react 아이콘. `next.config.ts`에 `cacheComponents: true` |
| DB·로그인 | Supabase (Postgres + RLS, 이메일·비밀번호 로그인). 정의는 **`supabase/parts/01~06-*.sql` 조각**이 원본, `supabase/schema.sql`은 이어 붙인 전체본(`npm run schema`로 자동 생성) |
| 배포 | Vercel. **`main`에 push하면 자동 배포** → https://daego-ilpumta.vercel.app (고정 주소. `…-xxxx-liyu11.vercel.app` 같은 배포별 주소는 로그인 보호가 걸려 친구들이 못 연다) |
| 안드로이드 | Capacitor 8 (`android/`). APK는 배포 주소를 여는 껍데기라 웹을 다시 배포하면 앱도 바뀐다. **켜 둔 앱도 `UpdateWatcher`가 새 배포를 감지해 반영**(아래). APK를 다시 나눠 줘야 하는 건 아이콘·시작 화면·이름·권한·플러그인·주소가 바뀔 때뿐 |
| 학교 데이터 | NEIS 오픈 API (급식·학사일정) — 서버에서만 호출 |

**아이폰 (2026-11-22, 사용자: "아이폰은 APK를 못 받는다, 빨리 대책")**: 아이폰은 Safari **홈 화면에 추가**(PWA — `app/manifest.ts`, layout `appleWebApp`, `app/apple-icon.png`)로 쓴다. 친구들에게는 **`/install` 주소 하나**를 보낸다 — 로그인 없이 열리고(AuthProvider `PUBLIC_PATHS`), 기기를 알아봐(`lib/device.ts`) 아이폰 5단계 그림 안내 / 안드로이드 Chrome "앱 설치"(`beforeinstallprompt`를 `UpdateWatcher`가 미리 받아 둠) / 카카오톡 안 브라우저면 한 번 자동으로 `kakaotalk://web/openExternal?url=`로 Safari·Chrome에 넘기고 버튼도 보여 줌 / 다른 앱 안 브라우저는 ⋯ → 다른 브라우저로 열기 안내. 홈 화면 앱·APK로 열었으면 "이미 앱으로 열었어요". 로그인 화면·홈에 `InstallHint`(홈은 X로 닫기, localStorage `daego-install-hint-hidden`). 홈 화면 앱은 Safari와 저장소가 따로라 한 번 더 로그인해야 한다. 같이 고친 것: `SubHeader` 등 sticky 머리가 `h-14`에 `pt-[safe-area]`를 같이 써서 노치 있는 아이폰 홈 화면 앱(black-translucent)에서 높이가 눌렸다 → `h-[calc(3.5rem+env(safe-area-inset-top))]`.

**APK 만들기**: GitHub Actions `.github/workflows/apk.yml` — `main`에서 `android/**`·`android-shell/**`·`capacitor.config.ts`·`scripts/build-apk.mjs`·워크플로가 바뀌면 자동 빌드, Actions 탭 "Run workflow"로도(기본 브랜치가 main일 때만 버튼 보임). 결과는 실행의 Artifacts `daego-ilpumta-apk`(30일). 디버그 서명. **2026-12-06 사용자: "업데이트할 때마다 지웠다 깔지 않아도 되게"** → 저장소 Secret `ANDROID_DEBUG_KEYSTORE_BASE64`(debug.keystore — alias androiddebugkey, 비밀번호 android — 를 base64로)가 있으면 워크플로가 `$RUNNER_TEMP/daepumta.keystore`로 풀고 `DAEPUMTA_KEYSTORE` 환경변수로 넘겨 `android/app/build.gradle`의 `signingConfigs.debug`가 그 키로 서명한다(**`~/.android/debug.keystore`에 두는 방식은 Actions에서 무시돼 실행 9·10이 서로 다른 키였다 — APK의 v2 서명 블록 인증서를 비교해 확인**). 빌드 뒤 `apksigner verify --print-certs`의 인증서 SHA-256이 키와 다르면 워크플로가 실패한다(없으면 실행마다 키가 달라 예전 앱을 지워야 함, 워크플로가 경고), `android/app/build.gradle`의 versionCode = `GITHUB_RUN_NUMBER + 1`이라 새 APK가 업데이트로 덮어 깔린다. 키는 사용자에게 파일로 주고 사용자가 Secret에 넣었다(이 환경에서는 Actions secret API가 막혀 있음). **저장소가 공개라 키를 커밋하지 않는다**(누구나 업데이트인 척하는 앱을 만들 수 있게 됨). 키를 잃으면 한 번 더 지우고 깔아야 한다. 이 클라우드 환경에는 Android SDK가 없고 받을 수도 없어 여기서는 못 만든다.

**자동 업데이트 (2026-11-06, 사용자 요청: "패치할 때마다 APK를 받게 하기 번거롭다")**
- `next.config.ts`가 `NEXT_PUBLIC_BUILD_ID`(Vercel 커밋 SHA, 로컬은 `local-시각`)를 빌드에 넣고, `/api/version`(요청마다·no-store)이 지금 배포의 값을 돌려준다.
- `components/UpdateWatcher.tsx`(layout): 시작 5초 뒤·10분마다·앱으로 돌아올 때 비교. 다르면 → 3초 넘게 다른 앱에 갔다 돌아왔고 공부 중이 아니면 **바로 새로고침**(같은 버전으로는 탭당 한 번만, sessionStorage `daego-reloaded-for`), 그 밖에는 아래쪽 "새 버전이 나왔어요 · 업데이트" 알림. 서비스 워커는 없음(HTML은 Vercel이 `max-age=0`).
- 테스트: Playwright로 `/api/version`을 가로채 다른 값을 주고, `document.hidden`을 덮어써 `visibilitychange`를 흉내 냄.

**Git 작업 방식**
- 저장소: `Lolipop0222/-`. 배포 브랜치는 `main`. 세션마다 정해지는 **그 세션의 작업 브랜치와 `main`에 같은 커밋을 올린다** (`main`에 올려야 Vercel이 배포):
  `git push origin HEAD:<세션 작업 브랜치> HEAD:main`
  (예전 세션 브랜치 `claude/app-ui-design-nxs7yv`는 더 쓰지 않는다)
- push 전에 항상 `npx tsc --noEmit`, `npm run lint`, `npm run build` 통과 확인. 커밋 메시지는 한국어로 무엇을·왜.
- push 후 배포 확인: 새 페이지 주소가 200이 되는지 `curl`로 확인 (보통 30초~2분).

**명령어**: `npm run dev` / `npm run build` / `npm run lint`(schema.sql이 조각과 같은지도 검사) / `npm run schema`(조각 → schema.sql) / `npm run wordmaster`(단어 데이터 나누기) / `npm run apk -- https://daego-ilpumta.vercel.app`(APK, JDK 21·Android SDK 필요) / `node scripts/test-neis.mjs`(NEIS 키·응답 확인)

## 2. 환경변수 (값은 `.env.local`과 Vercel 설정에만. 이 파일·코드·커밋에 값을 쓰지 않는다)

| 이름 | 쓰는 곳 | 공개 여부 |
|---|---|---|
| `NEIS_API_KEY` | `lib/neis.ts` (서버 전용, Route Handler에서만) | **비밀**. `NEXT_PUBLIC_` 붙이지 말 것 |
| `NEIS_SCHOOL_CODE` | `lib/neis.ts` — 대전고 표준학교코드. 비우면 학교명으로 조회 | 공개 가능 (`.env.example`에 있음) |
| `NEIS_OFFICE_CODE` | `lib/neis.ts` — 시도교육청코드, 기본 대전 | 공개 가능 |
| `NEXT_PUBLIC_SUPABASE_URL` | `lib/supabase.ts` (브라우저) | 공개 (RLS가 지킴) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `lib/supabase.ts` (브라우저) | 공개 (publishable/anon 키) |
| `APP_URL` | `scripts/build-apk.mjs`가 APK 빌드 때 자동으로 넘김 (파일에 넣지 않음) | — |

- `NEXT_PUBLIC_*`은 **빌드할 때 코드에 박힌다** → Vercel에서 값을 바꾸면 다시 배포해야 반영.
- Vercel에 `이름=값` 한 줄을 통째로 넣은 적이 있어서 `lib/supabase.ts`의 `envValue()`가 앞의 `이름=`과 따옴표를 떼어 낸다.
- Supabase **secret / service_role 키는 쓰지 않는다** (RLS 우회). 지금 구조에서 필요 없다.
- `.env.example`에 이름 목록이 있다.

## 3. DB 구조 (`supabase/parts/` → `supabase/schema.sql`)

**적용 방법 (2026-11-05부터 조각)**: 전체본(1,300줄)을 SQL Editor에 붙여넣으면 느리고 렉이 심하다고 사용자가 말해서 **조각 5개**로 나눴다 — `01-core`(설정·프로필·기록·플래너·디데이·타이머), `02-security`(보안·문의함·복구 코드·계정 삭제·관리자), `03-groups`(스터디그룹), `04-titles`(칭호·프로필 그림/사진 제약·**순위 함수**), `05-storage`(Storage 버킷·사진·프린트 아카이브·관리자 사진/계정 삭제), `06-subjects`(계열·과목 목록 제약·세부 항목·인강 열과 이를 쓰는 함수 `start_session`·`title_stats`·`get_ranking`·`get_group_ranking`, 프로필 열 권한), `07-words`(워마 암기 진도 `word_progress`·퀴즈 최고 점수 `word_quiz_best`와 `wm_*` 함수 — profiles만 있으면 됨), `08-levels`(레벨·닉네임 테두리 `profiles.name_frame`과 `my_level`·`set_name_frame`·`player_cards` — **06이 먼저 있어야 함**: sessions.lecture·과목 '역사'), `09-admin-titles`(관리자 칭호 관리 `admin_*_title*` 함수 — 04의 `title_defs.custom·edited`, `user_titles.revoked` 열이 있어야 함), `10-admin-students`(관리자 학생 관리 `admin_list_students`·`admin_student_detail`·`admin_student_sessions`·`admin_update_student`·`admin_delete_session` — 02·04·06·07·08 필요), `11-manual`(직접 입력·내 일과 `time_presets`), `12-lectures`(인강 커리 `lecture_courses`·`lecture_logs`·`sessions.course_id`·`set_session_course`, 플래너 과제·데일리 루틴의 커리 `tasks.course_id`·`routines.course_id`와 트리거 — 01·06 필요). 번호 순으로 앞 조각이 있어야 하고, 각 조각은 여러 번 실행해도 안전(idempotent)하다.
- 스키마를 고칠 때: **해당 조각 파일을 고치고** `npm run schema`(전체본 재생성, `npm run lint`가 어긋나면 실패). 사용자에게는 **"바뀐 조각 이름"만** 실행하라고 안내하고 `supabase/README.md`의 변경 기록 표에 한 줄 추가한다. 새 기능이 크면 `06-…sql`처럼 새 조각을 만든다.
- **같은 제약·함수를 두 조각에서 만들지 않는다.** (예전에 사진 제약을 칭호 부분과 사진 부분에서 따로 만들어서, 사진을 올린 학생이 있으면 전체본 재실행이 `profiles_avatar_check … violated by some row`로 실패하는 버그가 있었다 → 04 한 곳으로 모음)
- **실제 DB에 무엇이 적용됐는지 확인하는 법**: 배포된 사이트 JS 묶음에 공개 URL·publishable 키가 들어 있다(`curl` 로 `/login` HTML의 `/_next/static/…js`를 받아 `supabase.co`, `sb_publishable_` 검색). 그 키로 읽기만 하는 요청: 함수 `POST /rest/v1/rpc/<함수>` → 있으면 `42501 permission denied`(로그인 필요), 없으면 `PGRST202`. 테이블 `GET /rest/v1/<테이블>?select=id&limit=1` → 있으면 `42501`, 없으면 `PGRST205`. 쓰기 요청이나 계정 만들기는 하지 않는다.
**교훈**: 사용자의 실제 DB가 오래된 버전일 수 있다(실제로 처음 버전에서 바로 올리다 `column "task_id" does not exist`가 났다). 스키마를 바꾸면 **처음 버전(커밋 97885ae)부터 지금까지 모든 버전에서 올리는 경우 + 새 DB**를 로컬 Postgres로 시험한다 (아래 7장). 열을 쓰는 정책·함수는 그 열을 만든 줄보다 뒤에 둔다.

| 테이블 | 내용 | 접근 |
|---|---|---|
| `app_settings` | `invite_code` 가입 초대코드 | 클라이언트 못 읽음 |
| `profiles` | 닉네임(2~12자, 고유)·학년(1~3)·반(**1~12**, 2026-11-22 20→12 — 01 표 정의 + 예전 DB는 10의 do 블록이 바꿈, 13반 이상 학생이 있으면 안 바꾸고 notice. 앱은 `MAX_CLASS`(lib/subjects.ts)·`ClassPicker` 6×2 칸)·avatar(프로필 그림 `그림:색`/사진)·title_code(대표 칭호)·track(문과/이과). **실명·학번 안 받음** | 본인만 조회. 직접 수정은 **열 권한으로** nickname·grade·class_no·avatar·track만 (title_code는 `set_title()`로만, 열 권한은 06에서) |
| `sessions` | 공부 기록: subject, started_at, ended_at, away_count, duration(계산 열), task_id(플래너 과제), label(기타 이름), detail(세부 항목), lecture(인강) | 본인만 조회. 쓰기는 함수로만 (기타만 직접 쓰기) |
| `ddays` | 직접 만든 디데이 (1인 30개) | 본인만 |
| `tasks` | 플래너 과제 (날짜·제목·과목·detail·lecture·완료·skipped·routine_id, 하루 30개) | 본인만 |
| `routines` | 데일리 루틴 (요일 배열 0=일…6=토, active, 20개) | 본인만 |
| `planner_days` | 날짜별 COMMENT·MEMO | 본인만 |
| `inquiries` | 문의함 (분류·내용 5~1000자·답변, 하루 5개) | 본인 조회·작성·삭제, 수정 불가. 답변은 관리자 함수로만 |
| `admins` | 관리자 user_id. **SQL Editor에서만** 추가 | 클라이언트 못 읽음 |
| `recovery_codes` | 비밀번호 복구 코드 **해시**(bcrypt) | 클라이언트 못 읽음 |
| `security_attempts` | 초대코드·복구 코드·그룹 코드 틀린 기록 (하루 지나면 지움) | 클라이언트 못 읽음 |
| `study_groups` | 스터디그룹 (이름 2~20자, 6자리 초대코드, owner_id) | 클라이언트 못 읽음 — 함수로만 |
| `group_members` | 그룹원 (group_id, user_id, joined_at) | 클라이언트 못 읽음 — 함수로만 |
| `title_defs` | 칭호 정의 64개 (code·이름·등급·분류·설명·metric·goal·unit·sort·active). `04-titles.sql`의 insert가 원본 | 클라이언트 못 읽음 (히든 이름 보호) — `my_titles()`로만 |
| `prints` | 프린트 아카이브 목록 (제목·분류 수행평가/학습지/시험 대비/기타·과목·학년(null=전 학년)·메모·file_path·file_name·크기) | 가입한(프로필 있는) 학생 조회, 추가·수정·삭제는 관리자만(RLS `is_admin()`) |
| Storage `avatars` (공개) | 프로필 사진 `<user id>/<16자>.webp|jpg`, 300KB | 내 폴더만 올리기·지우기, 관리자는 모두 지우기 |
| Storage `prints` (비공개) | 프린트 파일 `<uuid>.<확장자>`, 50MB | 프로필 있는 학생 읽기(서명 주소), 관리자만 올리기·지우기 |
| `word_progress` | 워마 단어별 복습 상자 (user_id, word_id 1~2000, box 1~5·6=외움, due 한국 날짜, seen·wrong). DAY = (word_id-1)/40+1 | 본인 조회만. 쓰기는 `wm_record`·`wm_import`·`wm_reset`로만 |
| `word_quiz_best` | 워마 DAY×방식(meaning·reverse·blank·relation)별 최고 점수 | 본인 조회만. 쓰기는 `wm_save_quiz`로만 |
| (`profiles.name_frame`) | 닉네임 테두리 코드. 직접 수정 불가(06 열 권한에 없음) → `set_name_frame()`이 레벨 확인 후 저장. 레벨이 내려가면 보여 줄 때 null | — |
| `user_titles` | 얻은 칭호 (user_id, code, earned_at, seen=알림 띄웠는지, revoked=관리자가 회수 — 줄을 남겨 자동 판정이 다시 안 줌). 영구 보관 | 클라이언트 못 읽고 못 씀 — 함수로만 |

**함수**: `create_profile(닉네임, 학년, 반, 초대코드)`(계열은 가입 직후 앱이 profiles.track을 따로 저장) / `start_session(과목, 과제id?, 세부 항목?, 인강?)` / `end_session(세션id, 이탈횟수, 종료시각?)` / `get_ranking(범위 'school'|'grade'|'class', 과목|null)` / `materialize_routines(날짜)` / `kst_day_start()`, `kst_week_start()` / `create_recovery_code()`, `recovery_code_created_at()` / `delete_my_account()` / `is_admin()`, `admin_list_inquiries()`, `admin_reply_inquiry(id, 답변)`, `admin_issue_recovery_code(닉네임)` / 스터디그룹: `my_groups()`, `create_group(이름)`, `join_group(코드)`(틀리면 null), `leave_group(id)`, `rename_group`, `regenerate_group_code`, `kick_group_member(id, 닉네임)`, `delete_group`, `get_group_ranking(id, 과목|null)`(그룹원만, 이번 주·오늘·공부 중) / 칭호: `check_titles()`(판정 + 아직 알림 안 띄운 새 칭호 반환), `my_titles()`(진행도, 못 얻은 히든은 ???), `set_title(code|null)` / 관리자: `admin_list_photos()`, `admin_remove_avatar(닉네임)`(내린 경로 반환 → 앱이 파일 삭제), `admin_delete_user(닉네임)`(관리자 계정은 불가) / 워마: `wm_record(jsonb [{id, ok}] 200개까지)`(라이트너 계산은 서버, KST 날짜), `wm_import(jsonb)`(기기 저장분 옮기기, 있는 단어는 그대로), `wm_reset(day|null)`, `wm_save_quiz(day, mode, correct, total)`(최고만 남김) / 레벨: `my_level()`(jsonb: level·xp·max_xp·frame·과목별 sec/cap), `set_name_frame(code|null)`('ok'|'locked'|'invalid'), `player_cards(닉네임[] 100명까지)`(순위·그룹 화면의 레벨·테두리), 내부용 `level_xp_of(uuid[])`. `get_ranking`·`get_group_ranking`은 프로필 그림·대표 칭호(이름·등급)도 돌려주고, **`06-subjects.sql`**에 있다(열이 바뀌어 drop 후 create). 모두 `authenticated`만 실행 가능. **예외: `reset_password_with_code(이메일, 코드, 새 비밀번호)`만 anon도 실행**(로그인 전에 쓰므로). 내부용 `issue_recovery_code(uuid)`와 트리거 함수는 아무도 직접 못 부른다.

**스터디그룹 규칙**: 한 사람이 들어가는 그룹 5개, 만든 그룹 3개, 그룹 30명, 코드 15분에 10번 틀리면 잠김. 방장이 나가거나 계정을 지우면 `group_member_left` 트리거가 가장 먼저 들어온 사람에게 방장을 넘기고, 아무도 없으면 그룹을 지운다. 그룹 순위 규칙은 `get_ranking`과 같다(4시간 넘는 세션·기타 제외).

**칭호 규칙** (`supabase/parts/04-titles.sql`)
- 판정은 전부 서버: `title_stats(uid)`(내부용)가 숫자 값들(jsonb)을 계산 → `title_defs`의 `metric` 값이 `goal` 이상이면 지급. **칭호 추가 = `title_defs` insert 한 줄**(있는 metric이면), 새 조건이면 `title_stats()`에 값 하나 추가. 단어 퀴즈 칭호는 점수를 서버에 저장하게 되면 `quiz_…` metric을 더한다.
- 공부 시간 = 순위와 같은 기준(기타 제외, 한 기록 1초~4시간). 날짜·요일·시각은 KST, 기록은 시작한 날. 연속 출석 = 하루 30분 이상인 날의 최장 연속(gaps-and-islands). 히든 일부(리셋 사냥꾼·새해·작심삼분)는 진행 중 기록도 봄(기타·4시간 넘게 켜 둔 것 제외).
- 주간 순위 칭호(반/학년/전교 1위) = **끝난 모든 주**(이번 주 제외)를 본다 → 앱을 안 연 주도 나중에 소급. 그 주 5시간 이상 + 그 범위에 그 주 기록 있는 학생 3명 이상, 공동 1위 모두 지급. 반·학년은 지금 프로필 기준.
- **과목 칭호 (2026-11-22 교체, 사용자 요청)**: 예전 과목 칭호(과목 누적 50시간, `subj_*` 6개)는 04에서 `delete` — 얻은 기록·대표 칭호도 사라짐. 새로 과목 레벨(전체 레벨 식을 그 과목 만렙 시간에 적용) 10「과목 뉴비」 희귀 · 40「과목 중수」 초희귀 · 70「과목 고수」 영웅 · 99「과목 마스터」 신화, code `slv_<과목>_<레벨>`, metric `lv_kor`… unit `level`(진행도 "Lv.7/10"). 과목 레벨은 06 `subject_level(초, 과목)` = 앱 `subjectLevel()`과 같은 식(경계 1초까지 일치 확인), `level_subject_cap()`은 08에서 06으로 옮김. 이름은 이 세 곳을 같이 고친다: 04 insert, 09 `title_metric_unit`, `lib/adminTitles.ts` `METRICS`.
- **과목 1,000시간 전설 (2026-11-22, 사용자: "평범한 황금빛이 아니라 과목별로 어울리게")**: code `sub1k_<과목>`, metric `sub_*` 3,600,000초 — 국어 문장가(한지·먹·명조, 낙관 그림자) · 영어 네이티브(옥스퍼드 남색·상아색 명조 이탤릭·붉은 안쪽 띠) · 수학 Q.E.D.(청사진 모눈 흐름·흰 점선·고정폭) · 사회 세계 시민(바다→땅 지도색과 경선이 흐름) · 과학 유레카(형광 글자·거품이 올라감) · 역사 사관(주칠 바탕·금빛 명조·위아래 단청 띠). 모든 테마에서 같은 색. **code로 고른다**: `lib/titles.ts` `SIGNATURE_TITLES`·`signatureOf`·`ringClass`, `TitleBadge`의 `code` 속성(아이콘 낙관·따옴표·Σ·지구·플라스크·두루마리), `ProfileAvatar`의 `titleCode`(테두리 `.ring-sig-*`), CSS `.tb-sig-*`. 그래서 `get_ranking`·`get_group_ranking`이 `title_code`도 돌려준다(06). 문장가·네이티브·사관 배지는 `ensureSerifFont()`로 명조를 불러온다.
- **스페셜 등급 (2026-11-22, 사용자: "히든은 숨겨진 칭호, 스페셜은 특별한 느낌, 스페셜은 전부 디자인이 다른 게 특징")**: grade `special`(04 `title_defs_grade_check`, 09 `admin_save_title`, `lib/titles.ts` GRADES 맨 앞·GRADE_RANK 7). 칭호마다 디자인이 다르다 — `lib/titles.ts` `SPECIAL_TITLES`(code → 디자인)·`specialOf`, `TitleBadge`(`tb-sp tb-sp-<디자인>`, 아이콘 `SP_ICON`), `ringClass`(`ring-sp-*`), CSS `.tb-sp-*`·`.ring-sp-*`(모든 테마 같은 색): 장원 급제 홍패(어사화가 흔들림)·No.1 바시티 재킷·최댓값 그래프 꼭짓점·지지율 1위 선거 포스터(득표 막대)·1번 원소 주기율표 칸·태조 곤룡포·능화반 남보라 홀로그램+「能」·대능인 백금 무지갯빛+별·능화 추락자 기울어진 별똥별. 관리자가 새로 만든 스페셜과 "스페셜" 등급 이름표는 기본 `.tb-special` — **「VIP 블랙카드 × 네온」**(검은 카드·은빛 글자·이중 테두리·은빛 광택에, 사용자 요청 "밋밋하니 네온이랑 섞어 줘, 색은 유지"로 글자·테두리가 은백색 네온관처럼 빛나고 가끔 깜빡임 `sp-neon`, 프로필 테두리 `.ring-special`은 검정·은빛이 도는 고리 — 히든 밤하늘·오로라와 다른 등급 색과 겹치지 않게. 2026-11-22 홀로그램 → 노을빛 입장권 → 사용자가 후보 7개(네온·홀로 스티커·블랙카드·리본·팝아트·크롬·시트러스) 중 블랙카드로 정함). **능화반 칭호** `nh_class`(능화반)·`nh_keep`(대능인 — 한 번도 안 떨어짐)·`nh_fall`(능화 추락자) = metric `manual`, 학생이 문의함 "칭호 인증"으로 사진과 함께 인증 → 관리자가 칭호 관리에서 준다.
- **과목 1위 스페셜 (2026-11-22, 처음엔 히든이었다가 스페셜로 옮김)**: code `top_<과목>`, metric `wtop_*`(06 title_stats의 `wks`·`topsub`) = 끝난 주 그 과목 전교 1위(그 주 그 과목 3시간 이상 + 그 과목 기록 학생 3명 이상, 공동 1위 포함) — 국어 장원 급제 · 영어 No.1 · 수학 최댓값 · 사회 지지율 1위 · 과학 1번 원소 · 역사 태조.
- 중복 없음: `user_titles` primary key + `on conflict do nothing`. 알림은 `seen`으로 한 번만.
- **관리자 칭호 관리 (2026-11-21, `/me/admin/titles`, 09)**: 이름·등급·분류·설명·조건(자동 metric+목표 / `manual`=관리자가 줄 때만)·보이기(active) 고치기, 새 칭호(code `c_`+10자, `custom`), 관리자가 만든 것만 지우기(기본은 숨기기만), 닉네임으로 주기(`seen=false`라 그 학생에게 토스트)·회수(`revoked`, 대표 칭호면 뗌), 가진 학생 목록, 닉네임 자동 완성. 고친 칭호는 `edited=true` → 04를 다시 실행해도 04의 insert가 덮어쓰지 않음(`on conflict … where not edited`). 고를 수 있는 조건 목록은 09 `title_metric_unit()`과 `lib/adminTitles.ts`의 `METRICS`를 같게(새 조건은 06 `title_stats()`에 값 추가 후 둘 다).
- cron이 없어서 앱이 `check_titles()`를 부른다(`components/TitlesProvider.tsx`): 앱 열기, 공부 기록 변화(study.version), 플래너 과제 완료(`requestTitleCheck()` 이벤트), 내정보·칭호 화면 열기. 새 칭호는 위에 소리 없는 토스트.
- 등급 (2026-11-22 개편, 사용자 요청): 일반(common) < 희귀(rare, 초록) < **초희귀(superrare, 파랑 + 빛)** < 영웅(epic) < **신화(mythic, 붉은 불꽃 그라데이션이 일렁)** < 전설(legendary), 그리고 히든(hidden, **밤하늘 바탕 + 오로라빛 글자·테두리가 흐름**, 모든 테마에서 같은 밤하늘). 사용자 말은 "전설 밑에 신화"라 신화를 전설 바로 아래로 둠. 기본 칭호는 한 번만 등급을 올림(일반→희귀, 희귀→초희귀; 04의 do 블록, `app_settings` 키 `title_grades_v2`로 두 번 안 오름, 관리자가 고친 칭호도 포함). 등급 목록은 04 `title_defs_grade_check`, 09 `admin_save_title`, `lib/titles.ts`의 `GRADES`·`GRADE_RANK`, `TitleBadge`의 아이콘(희귀 Diamond(마름모)·초희귀 Gem(다이아몬드)·영웅 Shield·신화 Flame·전설 Crown·히든 Eye)을 같이 고친다. 색·모양은 `globals.css`의 `--g-*`, `.tb-*`(배지), `.ring-*`(프로필 그림 테두리). 움직임은 `prefers-reduced-motion`이면 멈춤.
- 프로필 그림 = 사진 대신 그림 24개 × 과목색 8개(`lib/titles.ts`의 `AVATAR_ICONS/COLORS`, 실명·얼굴 안 받는 원칙). DB는 `그림:색` 모양만 검사. 대표 칭호 등급이 그림 테두리 색이 된다.
- 예전 DB 호환: `AuthProvider`는 avatar·title_code 열이 없으면(42703) 예전 열만 읽는다.

**사진 프로필·프린트 아카이브 규칙** (`supabase/parts/05-storage.sql`, Supabase Storage. 사진 avatar 제약·`profiles_avatar_guard` 트리거는 `04-titles.sql`)
- 사진 프로필: 사용자가 "무조건 넣어"라고 해서 넣음. 부적절한 사진은 관리자가 `/me/admin`에서 내리거나 계정 삭제(사용자 방침). 앱(`lib/photos.ts`)이 가운데를 정사각형으로 잘라 320px webp(안 되면 jpg)로 다시 그려 올린다 → 용량 작고 EXIF(위치 등) 제거. avatar = `photo:<user id>/<16자>.webp`, `profiles_avatar_guard` 트리거가 **내 폴더 사진만** 허용하고 `avatar_at`을 기록. 사진을 바꾸거나 지우면 예전 파일도 지움, 계정 삭제 전에 내 폴더 파일 삭제(`removeAllMyPhotos`).
- 공개 버킷이라 주소를 아는 사람은 볼 수 있음(경로에 무작위 16자). CSP `img-src`에 `https://*.supabase.co` 추가함.
- 프린트 아카이브(`/prints`): 관리자는 항목마다 연필 버튼으로 **그 자리에서 제목(+메모·분류·과목·학년) 고치기**(`PrintEdit`, Enter 저장·Esc 취소, `updatePrint`, 2026-11-22 사용자: "내가 올린 문서 제목을 쉽게 바꾸게"). 관리자는 오른쪽 위 "올리기" → 파일 여러 개(끌어다 놓기 가능) + 분류·과목·학년·메모 한 번에 → 학생들에게 바로 보임. 파일은 비공개 버킷, 열 때 10분짜리 서명 주소(`openPrint`, 아이폰 팝업 차단 때문에 빈 창을 먼저 연다). PDF·사진은 바로 보기, 한글·오피스는 내려받기. 학생 화면 기본은 "내 학년"(+전 학년) 필터.
- 로고: 사용자가 준 Print Archive 로고(검은 바탕 PNG)를 파란 부분·회색 글자 두 장의 투명 마스크(`public/print-archive/logo-blue.png`, `logo-gray.png`)로 나눠 CSS mask로 칠한다(`components/PrintArchiveLogo.tsx`, 색 `--pa-blue`/`--pa-ink`) → 모든 테마에서 보임. 쓰는 곳: 프린트 아카이브 머리, 홈 카드, 관리자 화면. (로딩 화면은 2026-11-06부터 대품타 로고로 바뀜 — 아래)

**로그인 화면**: 대품타 엠블럼 + 시간 명언(`lib/quotes.ts`, 열 때마다 하나, 출처 분명한 것만 — 주희·도연명·프랭클린·윌리엄 펜·노자·속담). 타이머 탭 이름 "일품타"는 그대로.

**앱 아이콘·로딩 화면 (2026-11-06, 사용자가 준 그림 3장)**
- 그림: ① 엠블럼+대전고+「일등급을 품은 타이머」+≡ DAEJEON HIGH SCHOOL · STUDY PLANNER (첫 화면용) ② 엠블럼+「대품타」+≡ 영문 줄 (앱 안 로딩용) ③ 시계 로마 숫자 + 高 방패 엠블럼 (앱 아이콘). 원본은 저장소에 없고, 요소별 투명 마스크로 나눠 `public/brand/`에 둔다: `emblem-ring.png`(로마 숫자), `emblem-shield.png`(高 방패, 둘 다 512 정사각·같은 위치), `title-ildeunggeup.png`, `daepumta-1~3.png`(대·품·타, 같은 틀 크기라 겹치면 제자리). ③ 원본 jpg의 옅은 대각선 워터마크는 밝기 기준으로 지우고 grey closing으로 메움.
- `components/BrandLoader.tsx`: `StartSplash`(① — `AuthProvider`가 로그인 확인 전에 보여 줌, 이번 탭에서 처음 열 때만 **최소 1.8초**(sessionStorage `daego-intro-seen`), 새로고침·이동 때는 바로), `AppLoader`(② — 화면 단위 "불러오는 중" 자리와 `app/loading.tsx`, `size="inline"`은 작은 엠블럼+글자로 작은 목록용), `Emblem`. 휴대폰 세로라 ①은 엠블럼 아래로 글자를 쌓았다. 틀 폭은 `min(330px, 85dvh)`라 가로로 눕힌 휴대폰에서도 화면 안에 들어온다. 영문 줄·대전고는 진짜 글자(Pretendard), ≡는 CSS 막대.
- 움직임(`globals.css` `.em-*`, `.bl-*`, CSS만): 시계판이 12시부터 시계 방향으로 그려짐(conic mask, `@property --em-sweep`) → 금색 불빛이 숫자를 한 칸씩 째깍 돎(`steps(12)`, 꼬리 두 칸) / 高 방패가 톡 튀어나와 숨 쉼 / 대전고·선이 나타나고 제목이 왼쪽부터 써지듯(clip-path) + 금빛이 스쳐 감 / ≡ 막대가 차례로 / 대품타 글자가 차례로 통통. `prefers-reduced-motion`이면 멈춤. 색은 테마 글자색 + `--brand-gold`(어두운 테마 #d1aa3a, 라이트·종이·솔라라이즈드 #8c6f17).
- 아이콘: 크림색(#F4F2EC) 바탕에 검은 엠블럼. 웹 `public/brand/icon-192/512.png`, `icon-maskable-512.png`(안전 영역), `app/icon.png`(탭), `app/apple-icon.png`(아이폰), 안드로이드 `android/app/src/main/res/mipmap-*/ic_launcher*.png`(적응형 전경 + 배경색 `values/ic_launcher_background.xml`). 안드로이드 시작 화면은 **`drawable/launch_screen.xml`**(바탕색 `values/splash.xml`의 #0B0D12 + 해상도별 `drawable-*dpi/splash_logo.png` 엠블럼+제목을 **늘리지 않고 가운데**). 2026-11-21까지는 `splash.png` 한 장을 `android:background`로 화면 전체에 늘려서 긴 휴대폰에서 비율이 깨졌다(사용자 신고) → 고침. Android 12+는 `windowSplashScreenBackground`도 같은 색. **APK 아이콘·시작 화면은 APK를 다시 빌드해야 바뀐다**(`npm run apk -- https://daego-ilpumta.vercel.app`, 웹 쪽은 배포만으로 바뀜).

**관리자 등록**: `insert into admins (user_id) select id from profiles where nickname = '닉네임' on conflict do nothing;` — 사용자(앱 주인)가 직접 실행. 관리자면 내정보에 "관리자" 메뉴(`/me/admin`)가 보인다.

**보안 규칙 (2026-11-05 강화)** — 새 기능을 만들 때도 지킨다
- 새 테이블: RLS 켜고 `to authenticated` 정책만, `revoke all on … from anon`. 학생이 직접 쓰는 테이블엔 개수·날짜 범위 제한 트리거(`planner_limits`, `ddays_limit`, `date_range_guard`, `etc_session_guard`, `inquiries_guard` 참고).
- 새 함수: `security definer`면 `set search_path = public`, 끝에서 `revoke execute … from public, anon` + `grant … to authenticated`를 꼭 쓴다 (Supabase는 새 함수를 anon도 부를 수 있게 만든다).
- 틀린 시도를 세야 하는 함수(초대코드·복구 코드)는 **오류를 던지면 기록도 되돌아간다** → 기록 후 null이나 결과 글자('invalid' 등)를 돌려준다. `create_profile`은 코드가 틀리면 null을 돌려주고 앱(`app/login/page.tsx`)이 "초대코드가 맞지 않습니다"로 보여 준다. 15분에 5번 틀리면 잠김.
- 비밀번호 찾기 = 복구 코드(12자리, 60비트, 해시만 저장, 한 번 쓰면 삭제). 성공하면 `auth.users.encrypted_password`를 bcrypt로 바꾸고 `auth.sessions`를 지워 다른 기기를 로그아웃. 메일 재설정은 Confirm email을 꺼 뒀고 Supabase 기본 메일은 팀원 주소로만 보내져서 안 쓴다(쓰려면 커스텀 SMTP 필요).
- 계정 삭제 = `delete_my_account()`가 `auth.users`를 지움 → cascade로 모든 기록 삭제. 앱은 비밀번호를 다시 확인하고 닉네임을 똑같이 쓰게 한 뒤 부른다.
- 웹: `next.config.ts`의 보안 헤더(CSP — 스크립트는 self, 통신은 self+`*.supabase.co`, CSS·글꼴은 jsdelivr만 / iframe 금지 / HSTS 등). 외부 스크립트·이미지·API를 새로 쓰면 CSP에 추가해야 한다. API 주소의 달 파라미터는 `validMonth()`로 검사.
- `dangerouslySetInnerHTML` 쓰지 않는다. 학생이 쓴 글(문의·닉네임·그룹 이름)은 React가 글자로만 그린다. 예외는 `app/layout.tsx`의 테마 부팅 스크립트 하나(`lib/themes.ts`의 고정 문자열, 사용자 입력 없음).

**초대코드 방식**: 가입 = 이메일·비밀번호(Supabase Auth, **Confirm email 꺼 둠** — 무료 메일 한도 때문) → `create_profile`에 닉네임·학년·반·초대코드. 코드가 틀리면 프로필이 안 생겨 앱을 못 쓴다(로그인 화면의 프로필 단계에 머묾). 기본값 `DAEGO2026`이지만 사용자가 바꿨을 수 있다. 바꾸기: `update app_settings set value = '새코드' where key = 'invite_code';`

**시간 기록 규칙** (계획서 6.1·6.2)
- 클라이언트는 시간을 숫자로 보내지 않는다. 시작·종료 시각은 **서버 now()**. 길이는 계산.
- 새로 시작하면 켜져 있던 세션은 서버가 끝낸다.
- 앱을 30초 넘게 벗어나면 자동 정지 — 벗어난 순간을 `p_end_at`으로 보낸다(서버는 **줄이는 쪽으로만** 반영).
- 한 세션 4시간 초과는 합계·순위에서 제외. 하루 16시간을 채우면 더 시작 못 함.
- 하루 = 한국 시간 0시 기준, 세션은 **시작한 날**에 셈. 순위는 **매주 월요일 0시(KST)** 초기화.
- 순위는 닉네임·학년·반·합계·공부 중 여부만 내보낸다. 진행 중 세션은 끝나야 합계에 들어간다.
- **기타**는 순위·공부 합계·16시간 상한·"공부 중" 표시에서 모두 제외. 대신 RLS로 본인이 직접 추가·수정·삭제 가능(기타 → 다른 과목으로 바꾸는 건 막힘).
- `lib/study.ts`는 schema.sql을 다시 실행하기 전 DB(task_id·label 열 없음, 예전 start_session)에서도 타이머가 돌도록 예전 방식으로 대체한다. 새 테이블이 없으면 플래너·디데이 추가는 "준비 중"으로 표시.

## 4. 참고 문서·데이터 위치

| 경로 | 내용 |
|---|---|
| `docs/NEIS_API.md` | NEIS API 명세. **NEIS 코드는 이 문서 기준**. 8장 = 실제 응답에서 확인한 차이 (숫자 필드, 알레르기 번호 형식, 학년 필드 `*` 등) |
| `scripts/test-neis.mjs` | 키·학교코드·실제 응답 확인 |
| `data/wordmaster/README.md` | 워드마스터 수능 2000 데이터 **v2** 설명 (DAY 1~50 × 40단어, 예문 3개씩 + 해석, 유의어·반의어·파생어·숙어 11,130개, 어원 191개, `source` textbook/original). 2026-11-06 사용자가 준 zip으로 교체. `schema.sql`·`seed.py`(service role 키 필요)는 **안 쓴다** — 단어 자료는 정적 JSON, DB에는 학생 진도만(07) |
| `public/wordmaster/day-NN.json`, `index.json` | DAY별로 나눈 것(필드 `ety`·`syn`·`ant`·`der`·`phr`, 교재 것만 `tb:1`)과 2000단어 [id, day, word, meaning] 목록 (`npm run wordmaster`로 다시 만듦) |
| `lib/meals.ts` | 2026년 11월 식단표(학교 한글 파일에서 옮김, 알레르기 번호 포함). NEIS 실패 시 대신 쓰고, "슈퍼 프라이데이" 메모는 NEIS에 없어 여기서 덧붙임 |
| `supabase/parts/`, `supabase/README.md` | DB 정의 조각 01~05(원본)와 실행 순서·변경 기록. `supabase/schema.sql`은 자동 생성 전체본 |
| `README.md` | 화면 목록, 파일 구조, Supabase·APK 설정 방법 |
| `AGENTS.md` | Next.js 16 에이전트 규칙 (`next dev`가 자동으로 다시 씀) |

**NEIS 연동 구조**: `lib/neis.ts`(파싱·페이지 반복·오류 코드, `use cache` 몇 시간) → `/api/meals/[month]`, `/api/schedule/[month]`(토요휴업일 제외), `/api/exams`(앞으로 6개월 시험: 고사·학력평가·모의평가·수능, 며칠짜리 묶음, 학년 거르기는 화면에서). 문서 6장의 "하루 1회 cron → Supabase `school_cache`"는 **아직 안 함**.

## 5. 사용자가 정한 규칙

- **과목 (2026-11-06 개편)**: 순위에 들어가는 6과목 **국어·영어·수학·사회·과학·역사**(순서도 이대로) + **기타**(순위·합계 제외, 나만 보고 직접 편집). 예전 '한국사'는 '역사'로 바꿨고(06이 기존 기록도 옮김), 예전 '인강' 과목은 없앴다(예전 인강 기록 → 기타 이름 '인강', 과제·루틴 → 과목 없음). 목록은 `lib/subjects.ts`와 `06-subjects.sql`의 subject 제약 4곳(sessions·tasks·routines·prints)을 같이 고친다. 예전 DB 값은 `normalizeSubject()`가 읽을 때 바꿔 준다.
- **세부 항목 (2026-11-06 학년별로 개편)**: `lib/subjects.ts`의 `detailsFor(학년, 계열, 과목)`. **1·3학년은 문이과 구분 없음, 2학년만 계열(문과/이과)** — 계열은 가입 때 2학년만 고르고, 내정보 → 학년·반·계열(`/me/track`)에서 학년·반·계열을 바꾼다(학년이 올라가면 여기서).
  - 1학년(`GRADE1_DETAILS`): 국어 공통국어1·2, 수학 공통수학1·2, 사회 통합사회1·2, 과학 통합과학1·2, 역사 한국사1·2, **기타 한문·정보**(기타 세부 항목은 1학년만 — 사용자가 1학년 설명 안에서 말함), 영어 없음
  - 2학년(`SUBJECT_DETAILS[계열]`): 국어 독서와 작문·문학(공통) / 이과 — 수학 미적분Ⅱ·확률과 통계·대수·미적분Ⅰ, 과학 물질과 에너지·세포와 물질대사·지구시스템 과학·역학과 에너지·통합과학1·2, 사회 통합사회1·2, 역사 한국사 / 문과 — 수학 확률과 통계·경제수학·미적분Ⅰ·대수, 사회 윤리와 사상·법과 사회·정치와 법·한국지리·통합사회1·2, 과학 통합과학1·2, 역사 한국사·세계사. 계열이 없으면 문이과 공통인 것만 + "계열을 고르면 세부 과목이 나와요"
  - 3학년(`GRADE3_DETAILS`, 문이과 공통, **사용자가 말한 것만**): 국어 독서와 작문·문학·화법과 언어, 수학 미적분Ⅰ·대수·확률과 통계, 과학 통합과학1·2, 사회 통합사회1·2, 역사 한국사, 영어 없음
  - **순위는 과목까지만**. DB는 세부 항목 길이만 검사(목록은 앱이라 SQL 실행 없이 바뀜). 예전 '한국사' 기록은 06이 과목 '역사' + 세부 항목 '한국사'로 옮긴다. 데일리 루틴은 과목(+ 인강 커리, 아래)만 — 세부 항목은 아직.
- **인강**: 과목이 아니라 국영수사과역 각 과목에 붙는 표시(`lecture`). **TIMETABLE에는 빗금으로 보이지만 총 공부 시간·순위·공부 시간 칭호·16시간 상한·"공부 중" 표시에서는 빠진다**(기타와 같은 취급, `isCounted()`/SQL `subject <> '기타' and not lecture`). 홈·타이머에 인강 시간은 따로 보여 준다. **단 레벨 경험치·과목 레벨(과목 칭호 lv_*·테두리·한정 프로필·테마)에는 들어간다**(2026-12-06, 사용자: "랭킹·순공 시간에는 안 들어가지만 레벨업에는 포함") — 08 `level_xp_of`·`subject_level_of`·`my_level`(과목별 `lecture_sec`도), 06 `title_stats`의 `lvs` CTE, 10 관리자 과목 레벨. 과목 1,000시간 전설(`sub_*`)은 순공 기준 그대로.
- **인강 탭 (`/lectures`, 2026-12-06, 12, 아래 탭 6개째 — `BottomNav` grid-cols-6, 아이콘 slot `lecture`)**: 사용자: "내가 타는 커리를 등록하면 하루에 몇 강을 듣고 얼마나 듣고 이 속도면 얼마 뒤에 완강하고 전체에서 몇 %나 들었는지 등 다양한 통계". 커리 = `lecture_courses`(강좌 이름·선생님·과목·세부·전체 강 수 1~500·등록 전에 들은 강 `base_count`·1강 평균 길이 분·배속·시작일·목표일·보관, 1인 30개), 수강 기록 = `lecture_logs`(커리×한국 날짜 한 줄 `count`, 오늘까지만·합이 전체 강 수 이하 — 트리거). 진도 = base + 기록 합. 인강 공부 기록(타이머·직접 입력)은 `sessions.course_id`로 커리에 이음 — `set_session_course`(내 것·인강·같은 과목만). 통계는 앱 `lib/lectures.ts`(`courseStats`·`overallStats`): 진도 %·남은 강·오늘/이번 주 강 수·하루 평균(최근 7일·전체)·예상 완강일(최근 7일 페이스, 없으면 전체 평균, 오늘 이미 들었으면 내일부터)·목표일 대비(여유/딱 맞음/N일 늦음, 필요한 하루 강 수)·들은 시간(이은 기록)·1강 실제 평균(이은 기록이 있는 날만)·남은 예상 시간(1강 길이÷배속 또는 실제 평균)·공부한 날·연속·최고 기록·요일별 평균. 그래프 `components/lectures/LectureCharts.tsx`(진도 고리·날짜별 막대(커리 과목색으로 쌓기)·진도 그래프=누적 실선+예상 점선+목표일 세로선·요일별). 화면: 목록(오늘·이번 주 강 수와 인강 시간, 14일 막대, 듣는 중 카드마다 +1, 완강·보관함, 과목별 인강 시간 도넛) → 상세(`CourseDetail`: 오늘 −/+·+1/+2/+3강, 다른 날 고치기, 날짜별 기록 고치기, 이은 기록·최근 2주 안 이은 같은 과목 인강 기록 잇기, 보관·삭제) / 등록·고치기(`CourseForm`). 주소 `?c=`·`?new=1`·`?edit=`를 pushState(학생 관리와 같은 방식). 타이머: 인강을 켜면 그 과목 커리 칩 → 시작 후 `set_session_course`, 정지하면 "「커리」 몇 강 들었나요?" 1~4강. 직접 입력: 인강이면 커리 칩 + 들은 강 수 → 기록 후 시작 시각으로 그 기록을 찾아 잇고 그날에 강 수를 더함.
  - **플래너 과제 ↔ 커리 (2026-12-06 이어서, 사용자: "인강 평균 시간 입력은 지우고, 플래너에서 커리를 골라 그 시간이 채워지면 인강 시간도 채워지게")**: `tasks.course_id`(12) — `SubjectPicker`의 `courses` 속성(맨 위 「인강 커리」 칩 → 과목·세부·인강이 커리 것으로, 과목을 바꾸거나 인강을 끄면 풀림), 플래너 과제 추가·편집 시트에서 고름, 목록에 커리 이름. DB 트리거 `tasks_course_guard`(내 커리만, 과목·인강을 커리에 맞춤)와 **`sessions_course_from_task`(과제로 시작한 기록 → 같은 과목이면 그 커리에 이어 붙이고 인강으로)** — 그래서 타이머 ▶·직접 입력 어디서든 서버가 잇는다. 커리 폼에서 **1강 길이·배속 입력을 뺐다**(열은 남김, 앱은 안 씀) → 1강 평균·남은 시간은 실제 이은 기록으로만. 커리 상세에 「플래너 과제」(이 커리를 단 과제와 각 시간, `loadCourseTasks`).
  - **데일리 루틴 ↔ 커리 (2026-12-06 이어서, 사용자: "루틴에 인강 커리 만들어 놓은 거 적용할 수 있도록")**: `routines.course_id`(12). 루틴 화면(`app/planner/routines/page.tsx`) 추가 칸 위 「인강 커리」 칩(고르면 과목이 커리 과목으로), 목록 줄마다 ▶ 아이콘으로 커리 달기·바꾸기·떼기, 줄에 커리 이름. DB: `routines_course_guard`(내 커리만, 과목 = 커리 과목) · **`tasks_course_from_routine`**(BEFORE INSERT on tasks — 루틴이 만든 과제(`materialize_routines`, 01은 그대로)에 루틴의 커리·세부 항목을 넣음, 이름순으로 `tasks_course_guard`보다 먼저 돌아 과목·인강이 커리에 맞춰짐) · `routines_course_follow`(AFTER UPDATE — 루틴의 커리를 바꾸거나 떼면 **오늘(KST)부터의 안 끝낸 과제**도 따라 바꿈, 뗄 때 인강 표시도 끔). 앱은 12 전 DB면 커리 열 없이 읽고 저장(`lib/planner.ts` `listRoutines`·`addRoutine`).
  - **더 많은 그래프 (2026-12-06, 사용자: "통계 표시 방법을 더 늘려 줘, 아름답고 창의적으로")**: 인강 목록 — 완강 레이스(`CourseRace`, 지금 진도 동그라미 + 목표 페이스 주황 눈금 + 🏁), 인강 잔디(16주), 순공 vs 인강(주별 거울 막대 `BalanceMirror`, 최근 8주 전체 기록을 따로 읽음), 인강 듣는 시간대(`HourClock` 재사용). 커리 상세 — 진도 모자이크(칸 = 1강, 같은 날 덩어리·등록 전 옅게·다음 칸 반짝 `.lec-next`), 주별 페이스(+목표 페이스 점선). `lib/lectures.ts` `lectureDaily`·`weeklyBalance`·`weeklyCourse`·`lectureHours`·`mosaicCells`.
- **TIMETABLE**: 10분 칸을 통째로 칠하지 않고 실제로 공부한 구간만큼 왼쪽부터 칠한다(`timetableFills`, 칸 안 left·width). 진행 중 기록은 1초마다 너비가 늘고 CSS `transition: width 1s linear`로 이어져 **서서히 차오른다**(`.tt-fill`, 사용자 요청).
- **과목 자동 짐작 금지**: 과제 이름으로 과목을 자동으로 고르던 기능은 "오류 가능성" 때문에 사용자가 빼라고 했다. 과목은 학생이 직접 고른다. 플래너 과제 ▶ / 타이머 화면 과제 선택은 학생이 고른 과목으로만 시작한다.
- **과목 테마 6개 (2026-11-22, 사용자: "과목별 레벨 보상인 테마, 단순한 색깔놀이가 아니라 과목별 디자인, 프로 디자이너처럼")**: 국어 「한지와 먹」(한지 결+원고지, 일원상·낙관, 명조 제목) · 영어 「서재의 밤」(초록 가죽+줄 공책, 큰 따옴표, 타이머 판에 빨간 여백선, 명조) · 수학 「청사진」(모눈종이, 컴퍼스 작도) · 과학 「실험실」(벤젠 육각 격자, 원자 궤도) · 사회 「지도첩」(등고선+경위선, 나침반) · 역사 「궁궐의 밤」(금빛 창살, 연화문, 명조). id `subj-kor`…`subj-his`. 토큰 외에 `--texture`(바탕 무늬)·`--stage-texture`(`.bg-stage` 타이머 판)·`--ornament`(`body::before` 오른쪽 위 문양, 미리보기 칸에도)·`--font-display`(h1·h2, Noto Serif KR — ThemeProvider가 그 테마일 때만 jsdelivr CSS를 불러옴). SVG는 스크래치 스크립트로 만들었고 CSS에 data URI로 들어 있다. **열리는 조건: 그 과목 레벨 90**(2026-11-22 60→90)(`subjectLevel(sec, cap)` = 전체 레벨과 같은 식을 그 과목 만렙 시간에 적용, 화면에서만 계산·테마는 기기 저장이라 서버 검사 없음), 관리자는 언제나. 레벨 화면 과목별 경험치에 과목 Lv 표시, 보상표 90 = "과목 테마"(bySubject, 레벨 업 토스트에서는 뺌). 밝은 과목 테마(국어·사회)는 globals.css의 밝은 테마 묶음 3곳에 들어 있다. **2026-11-22 두 번째 손질**(사용자: "색이 너무 진해서 눈이 아파, 역사·사회는 괜찮음, 국어·사회 색 겹침"): 국어·영어·수학·과학 테마의 바탕·강조색·무늬를 옅게, 과목 색은 모든 테마에서 국어(붉은 계열)↔사회(황토·호박) 색차 ΔE 40 이상으로(노드·모카·종이 기본 테마 포함). **테마 아이콘**: `lib/themeIcons.ts`의 `ThemeIcon slot=…`이 아래 탭 5개·홈 카드(디데이·플래너·급식·순위·워마)·내정보 메뉴(스터디그룹·테마·레벨·칭호·프로필 사진·프린트) 아이콘을 과목 테마마다 바꾼다(국어 붓·두루마리·낙관, 영어 서재·회중시계·안경, 수학 도형·Σ·컴퍼스, 과학 원자·플라스크·현미경, 사회 지구·나침반·지도, 역사 궁궐·모래시계·왕관). 기본 테마는 원래 아이콘. 새 자리는 `IconSlot`·`DEFAULT`에 추가. 2026-11-22 화면 안 기능 아이콘도 추가(워마 암기 카드·퀴즈, 레벨 보상, 타이머 이탈·플래너 링크, 루틴, 학교 시험, 캘린더 일정·급식, 스터디그룹, 프린트, 내정보 학년·문의·보안·개인정보) — 닫기·지우기·더하기·화살표 같은 조작 아이콘은 일부러 그대로. **과목 테마 디테일**(같은 날, 사용자: "바꿀 때마다 완전히 새로운 테마를 꼈다고 느끼게, 덕지덕지는 말고"): globals.css "과목 테마 디테일" 구역 — ① 카드 테두리 `.card`(ui.tsx `Card`·홈 디데이·플래너, flush 카드는 `.card-flush`라 안쪽 선 없음): 국어 원고지 붉은 안쪽 선·종이 그림자 / 영어 가죽 바느질 점선 / 수학 도면 모서리 재단 표시 / 과학 유리판 윗빛·형광 / 사회 지도 축척 막대 띠 / 역사 단청 띠 ② 아래 탭 선택 표시 `.nav-mark`(낙관·책갈피 리본·작도 점·빛나는 점·나침반 바늘·금빛 마름모) ③ 탭 화면 제목 밑 장식 `.page-title::after`(붓 한 획+낙관·금박 두 줄·치수선·파동·점선 경로+핀·금줄 마름모) ④ 장착 연출 `.equip`: 테마 화면에서 다른 과목 테마를 고르면 약 2초 동안 문양이 그 과목답게 등장(먹 번짐·책장 넘김·컴퍼스 회전·궤도·나침반 바늘·연꽃 피어남) + 이름 + `motto`(lib/themes.ts), 누르면 닫힘. ⑤ **타이머 판** `components/TimerScene.tsx`(사용자: "타이머 연출·플래너까지 세부적으로, 레벨 보상이라 공들여"): 큰 숫자 뒤 SVG 시계 — 국어 붓으로 그려지는 일원상(붓끝 먹 맺힘)·영어 회중시계(로마 숫자, 금빛 분침=이 시간 진행, 빨간 초침 째깍)·수학 극좌표 작도(호·반지름·θ 각도)·과학 원자(공부 중 전자가 궤도를 돎, 반응 진행 %)·사회 나침반(바늘이 진행 방향, 점선 경로)·역사 앙부일구(十二支, 해 그림자). 바깥 진행 = 지금 시간의 0~60분, 다 채운 시간은 `HourMarks`(낙관 한자 숫자·책갈피 로마 숫자·Q.E.D. 네모·육각 분자·지도 핀·엽전), 시작하는 순간 `.ts-burst`, 시작 단추 `.timer-btn`(낙관 모양·밀랍 봉인·조준선·형광·나침반 테·금 메달). 과목 테마가 아니면 `hasTimerScene`이 false라 예전 큰 숫자 그대로. 판 크기 `min(256px,66vw)` — 더 키우면 시작 단추가 화면 밖으로 밀린다 ⑥ **플래너**: 완료 표시 `.task-check[data-done]`(국어 「完」 도장·영어 펜 체크·수학 Q.E.D.·과학 빛나는 체크·사회 핀·역사 엽전, 찍힐 때 쿵), 완료 줄긋기 색, MEMO 종이 `.memo-paper`(원고지·빨간 여백선 공책·모눈·점격자 실험 노트·점선·금빛 두 줄), 칸 이름 `.planner-label`(강조색, 국어·영어·역사는 명조) ⑦ 워마 암기 카드 면 `.wm-face`에 그 과목 판 무늬. 기본 테마에는 아무 영향 없음.
- **다크 모드 기본 + 테마 20개**(기본 다크·라이트·종이·노드·모카·그루브박스·솔라라이즈드·체리 마법서·실버 플럼·가넷 글로브·달빛 나침반·민트 서킷·호박빛 서고·고대비 + 시스템 설정 따라가기 — 체리 마법서~호박빛 서고 6개는 2026-11-09 사용자가 GPT로 만든 팔레트, danger만 카드 위 대비 4.5를 맞추려고 밝힘). 색은 `app/globals.css` 토큰, 공통 부품은 `components/ui.tsx`. **색을 코드에 직접 쓰지 않는다**(`text-black`, `bg-white`, `#hex` 금지) — 토큰(`bg-surface`, `text-muted`, `bg-stage`, `text-on-subject` 등)과 과목 색 `SUBJECT_COLOR`(=`var(--s-*)`)를 쓴다. 강조색 버튼 글자는 `text-bg`. 새 화면을 만들면 라이트·종이 테마에서도 스크린샷으로 확인한다. 테마를 추가하려면 `globals.css`의 `[data-theme="…"]`(토큰 전부)와 `lib/themes.ts` 목록을 같이 고친다. 테마는 기기 localStorage(`daego-theme`)에 저장, `<head>` 부팅 스크립트가 깜빡임을 막는다. 팔레트 출처: Nord·Catppuccin·Gruvbox·Solarized 공개 팔레트. 휴대폰 화면 기준(`max-w-md`), 한국어 존댓말(해요체) 문구.
- **가짜 데이터를 실제 데이터와 섞지 않는다**: 실데이터가 들어온 화면의 가짜(학사일정·수행평가·순위·스터디그룹 멤버)는 지웠다. 아직 기능이 없으면 "준비 중"으로 표시.
- **실명 받지 않음**, 닉네임만. 학년·반은 순위 범위용.
- 워마 퀴즈 제한 시간은 **셀프 옵션, 기본 끄기**.
- **워마 암기 (2026-11-06, "앱의 핵심 기능, 공들여서")**: 복습 상자 5단계(1·3·7·16·35일, 5단계 맞히면 외움). 처음 보는 단어 알면 2단계·모르면 1단계, 날이 된 단어 맞히면 +1·틀리면 1단계, 날 안 된 단어 맞혀도 그대로. 규칙은 SQL `wm_record`와 `lib/wordProgress.ts`의 `nextProgress`(낙관적 갱신)에 **똑같이** 있다 — 바꿀 때 둘 다. 암기 카드·퀴즈·복습 모두 답하면 기록. 07 전 DB에서는 localStorage(`wm:progress:<uid>`)에 저장 → 07 실행 후 처음 열 때 `wm_import`로 옮김. 못 보낸 결과는 `wm:outbox:<uid>`.
- **레벨 (2026-11-09)**: 1~99. 경험치 = 과목별 공부 시간 합(순위 기준: 기타·인강 제외, 한 기록 1초~4시간)이되 **과목마다 만렙 시간까지만**: 국어·영어·수학 각 500시간, 사회·과학(탐구) 각 300시간, 역사 150시간 = 2,250시간이 99. 레벨 = 1 + floor(98·√(xp/2250h)) (Lv2 약 14분, Lv10 약 19시간, Lv50 약 562시간). 식은 SQL `level_from_xp`와 `lib/levels.ts`에 똑같이. **해석은 사용자에게 확인 필요**했던 부분: 레벨은 하나(과목별 레벨 아님), 탐구 300시간은 사회·과학 각각으로 봄 — 바꾸면 `level_subject_cap`·`SUBJECT_CAP_HOURS`만 고치면 됨.
  - **보상표 (2026-11-22 다시 정함)**: 대부분 **과목 레벨**로 — 과목 칭호 10·40·70·99(04) · 과목 테두리 20·60·80 · 한정 프로필 30·50·80 · 과목 테마 90, 그리고 **전체 레벨 10·20·30·40·50·60·70·80·90·99에 일반 테두리가 하나씩**(새싹·물결·벚꽃·청동·은빛·금빛·자수정·오로라·별빛·대품타, 2026-11-22 공개 전 — 08 `name_frame_min_level()`과 `NAME_FRAMES.minLevel` 같게, 레벨 업 토스트에 그 테두리 이름이 뜬다). `LEVEL_REWARDS`(lib/levels.ts, bySubject·href), 숫자는 `lib/subjectRewards.ts`(`FRAME_TIERS`·`AVATAR_TIERS`)와 08(`name_frame_allowed`의 `array[20,60,80]`, `profiles_avatar_reward_guard`의 `array[30,50,80]`)을 같이 고친다.
  - **과목 테두리 18개** (`lib/subjectRewards.ts` `SUBJECT_FRAMES`, code `<kor|eng|math|soc|sci|his>-<1|2|3>`, CSS `.nf-<code>` — 모든 테마에서 같은 색, 1단계 정갈 → 2단계 장식 → 3단계 움직임·빛): 국어 먹선·낙관(印 도장)·일필휘지(먹 번짐+도는 붓) / 영어 책갈피·가죽 장정(금실 바느질)·채식 필사본(첫 글자 장식·금박) / 수학 모눈·작도(재단 표시)·무한(도는 빛+∞) / 과학 비커·분자 결합(양끝 원자)·플라스마(맥동·거품) / 사회 경위선·지도 테두리(흑백 축척 띠)·세계 일주(도는 지도색+핀) / 역사 창살·단청·일월(해·달+금빛). 국어·영어·역사는 명조(`NameTag`가 `ensureSerifFont`). `frameByCode`가 일반·과목 테두리를 같이 찾는다. 레벨 화면 "과목 테두리" 구역(`#subject-frames`).
  - **한정 프로필 18개** (avatar `lim:<과목>-<단계>`, `components/LimitedAvatar.tsx` SVG, 색은 globals.css `.la-<과목>`의 `--la-*`, 3단계는 움직임 `.la-enso`·`.la-orbit` 등): 국어 먹 한 방울·붓과 먹·일원상 / 영어 펜촉·펼친 책·깃펜과 잉크 / 수학 π·컴퍼스·황금 나선 / 과학 플라스크·이중 나선·원자 / 사회 나침반·지구본·대항해 / 역사 엽전·연꽃 수막새·일월오봉도. avatar 제약(04)은 `그림:색` 모양이라 `lim:kor-1`이 그대로 통과 → 08의 `profiles_avatar_reward_guard` 트리거가 과목 레벨 검사. `ProfileAvatar`가 `lim:`을 먼저 그린다. 프로필 사진 화면 "한정" 탭.
  - 08 내부 함수: `subject_of_key('kor')`, `subject_level_of(uuid, 과목)`, `name_frame_allowed(uuid, code, 전체 레벨)`(관리자는 모두 true) — `my_level`·`set_name_frame`·`player_cards`가 씀.
  - **캐릭터는 뺐다 (2026-11-12, 사용자: "좀 별로인 거 같아")**: 2026-11-11에 과목 캐릭터 4명(진화 4단계 × 표정 3개, `/me/character`, 홈 카드, `profiles.character_skin`)을 넣었다가 하루 만에 모두 지움(커밋 3802101에 있음). 08은 그 사이 실행한 DB를 위해 `character_skin` 열·`set_character`·`character_allowed`를 `drop … if exists`로 지운다. 다시 넣자고 하면 그 커밋을 참고.
  - 원래 테두리 10종은 10~99에 나눠 뒀다가 80으로 모았고, 2026-11-22 사용자 요청으로 다시 10~99에 하나씩.
  - 화면: `/me/level`(진행도·과목별 경험치·보상·테두리 달기/떼기·레벨표), 내정보 닉네임에 테두리+Lv, 순위·그룹 순위에 테두리(`NameTag`)+Lv 배지(`LevelBadge`), 레벨 업 토스트(`LevelWatcher`, 기기 localStorage `daego-level-seen:<uid>`와 비교, 처음 쓰는 기기는 알림 없이 기억). 모양은 `globals.css`의 `.nf-*`, `.lv`.
- 디데이: 학교 시험은 NEIS에서 자동(내 학년만) + 학생이 직접 추가.
- 플래너: 사용자가 준 **종이 플래너 양식**(YEAR/MONTH/DAY · D-DAY · COMMENT · TOTAL TIME · TASKS · TIMETABLE 6시~5시 10분 칸 · MEMO). TIMETABLE은 공부 기록으로 자동 색칠.
- 보류: 스터디그룹 생성, 캐릭터·재화·스킨(①). "가장 먼저 만들 수 있는 것부터" 순서로 ③퀴즈 타이머 → ②디데이 → ④플래너를 했다.
- **"실제로 되는지 테스트하고 결과(스크린샷) 보고"**를 자주 요청한다. 사용자 Supabase에 테스트 계정을 만들지 말 것(전에 만든 테스트 계정을 사용자가 지웠다) — 7장 방법으로 테스트.
- 계획서 원칙: 다 만들고 공개하지 말고, 친구 10명에게 써 보게 하고 반응을 보며 다음 기능을 정한다.

## 6. 현재 상태

**완료 (실데이터)**
- 로그인·가입(초대코드), 로그인 안 하면 `/login`으로 (개인정보 처리방침만 예외)
- 공부 타이머(`/timer`): 6과목+기타, 계열별 세부 항목·인강, 서버 시각 기록, 새로고침·탭 이동에도 이어짐, 30초 이탈 자동 정지, 플래너 과제 연결
- 오늘·이번 주 과목별 공부 시간(홈·타이머·내정보), 기타 시간은 따로 표시
- 순위: 전교/학년/반 × 전체/과목별, 내 순위 ±3명, 공부 중 초록 점
- 기타 기록(`/timer/etc`): 최근 30일, 직접 추가·수정·삭제
- 급식(조·중·석식, 알레르기 번호)·학사일정 — NEIS, 캘린더(`/calendar`)와 홈
- 디데이(`/dday`, 홈 카드): 학교 시험 자동 + 직접 추가
- 플래너(`/planner`)·데일리 루틴(`/planner/routines`), 홈 플래너 카드
- 워마(`/words`): 오늘 복습 수·이어서 외우기·내 진도·상자별 단어(실데이터)·DAY 1~50(외운 비율 막대·복습 점·최고 점수), 단어 찾기(`/words/search`, 영어·뜻)
  - DAY 화면(`/words/day/1~50`, `components/words/DayView.tsx`): 진도 막대, **암기 카드**(`Flashcards.tsx` — 새 단어/약한 단어/전체, 영→뜻·뜻→영, 눌러서 뒤집기(3D, `.wm-*` CSS), 옆으로 밀기·키보드, 뒷면 뜻·어원·예문(단계마다 기본/응용/심화)+해석·유의어·반의어·파생어·숙어, 발음 듣기 = 기기 speechSynthesis, 안 되면 버튼 숨김), **퀴즈** 4가지(뜻 고르기·단어 고르기·빈칸 채우기·유의어·반의어, 제한 시간 옵션, 최고 점수 계정 저장), 단어 목록(뜻 가리기·펼치면 예문 3개), DAY 진도 초기화
  - 복습(`/words/review`): 날이 된 단어를 낮은 단계부터 20개씩, 단계마다 문제가 어려워짐(1·2 뜻 고르기, 3·4 단어 고르기, 5 응용·심화 예문 빈칸), 틀린 건 끝에 한 번 더(기록 안 함), 홈 카드도 실데이터(`HomeWords`)
- PWA manifest·아이콘, 안드로이드 APK(Capacitor, 디버그 서명)
- 문의함(`/me/inquiry`)·관리자 화면(`/me/admin`: 답변, 복구 코드 대신 발급). **사진 첨부 5장(2026-11-22)**: `inquiries.photos text[]`(02, 5장·내 폴더 경로만 — `inquiries_guard`), 비공개 버킷 `inquiry`(05, `<uid>/<16자>.webp`, 3MB, 내 것·관리자만 보기), 앱은 긴 쪽 1600px로 줄여 올림(`lib/photos.ts` `shrinkPhoto`·`uploadInquiryPhoto`), 보기는 `components/InquiryPhotos.tsx`(서명 주소·크게 보기). 분류에 "칭호 인증" 추가(02 `inquiries_category_check`), 관리자 화면에서 칭호 관리로 바로 가는 링크. `admin_list_inquiries`가 photos도 돌려줌(drop 후 create). 계정 삭제 때 문의 사진도 지움
- **공부 시간 직접 입력(`/timer/manual`, 2026-11-22, 06·10·11)**: 사용자: "대전고는 전자기기 금지라 몇 시 몇 분부터 몇 시 몇 분까지 입력하면 반영되게, 타이머는 그대로". `sessions.manual`(06) + `add_manual_session(과목, 시작, 끝, 세부, 인강)`·`delete_manual_session(id)`(11). 서버 검사: 6과목만(기타는 앱이 기타 기록 `addEtcSession`으로), 오늘·어제(KST, 시작 기준)만, 미래 안 됨, 1분~4시간, 내 다른 기록과 겹치면 안 됨(4시간 넘어 이미 빠진 기록은 무시), 그날 공부 합계 16시간까지(인강은 상한 제외), 직접 입력 하루 20개, 학생별 advisory lock. 결과 글자 'ok'|'invalid'|'future'|'range'|'too_short'|'too_long'|'overlap'|'daily_cap'|'limit' → `MANUAL_MESSAGE`(lib/study.ts). 지우기는 내 직접 입력·오늘·어제만, 고치기는 지우고 다시. **순위·레벨·칭호·통계에 들어가지만** 앱을 켜 둬야 의미 있는 칭호(focus_2h·hour_exact·reset_hunter·short_count·newyear)와 통계 집중도에서는 뺀다(06 title_stats `not manual`, lib/stats `timer`). 화면: 날짜(오늘/어제)·과목(SubjectPicker)·시작~끝(type=time, 끝이 이르면 다음 날), 앱에서 먼저 겹침 경고, 그날 기록 목록(타이머/직접 입력/기타 표시). 들어가는 곳: 타이머 시작 단추 아래 "휴대폰 없이 공부했나요?", 플래너 TIMETABLE 아래. 관리자 학생 상세에 직접 입력 합계(`manual_sec`)·기록마다 "직접 입력" 표시. 앱 방침 "클라이언트는 시간을 숫자로 보내지 않는다"의 예외 — 그래서 서버 검사를 두었다.
  - **통계·일과 (2026-11-22 이어서, 사용자: "입력은 지금까지와 시스템이 다르니 통계도 맞춰 줘, 시간 입력할 때 자신이 정한 일과도 추가")**: 통계(`StatsPanel` in `components/stats/StatsView.tsx`, /stats와 관리자 학생 상세가 같이 씀)는 직접 입력 기록이 있으면 **전체/타이머/직접 입력** 고르기(`buildView(…, source)`), 전체일 때 「기록 방식」 카드(비율 막대 `SourceRatio` + 날짜/주별 누적 `SourceBars`, 직접 입력은 `--brand-gold` 빗금 `.src-hatch`), 집중도는 타이머만(직접 입력만 보면 「직접 입력 비율」), 한 번 평균·최장 기록에 직접 입력 표시. `lib/stats.ts` `Rec.manual`·`sourceSeries`·`Summary.manualSec/manualCount`. **내 일과** = 자주 쓰는 시간대 프리셋(이름·시작·끝, 원하면 과목·세부까지) — `lib/timePresets.ts`, **계정 저장 `time_presets`(11, RLS 내 것만, 20개 트리거)** — 처음엔 기기 localStorage `daego-day-plan:<uid>`였고 계정 표가 있으면 처음 열 때 옮기고 지움, 표가 없는 DB(PGRST205)면 기기 저장으로 대체. 누르면 채워지고(과목 있는 플래너 과제를 골랐으면 시각만) 그날 절반 넘게 기록된 일과는 ✓, 편집으로 지우기. **플래너 과제 연결**(사용자: "내가 말한 일과는 플래너에 적은 하루에 할 공부"): 입력 화면 위쪽에 그날(오늘/어제) 플래너 과제(`loadTasks` — 루틴도 넣음)가 보이고, 고르면 과목·세부·인강이 채워지고 `add_manual_session(…, p_task_id)`(11, 내 과제만, 과제 없으면 인자를 안 보내 예전 함수와도 호환)로 이어 붙여 플래너에 그 과제 시간이 쌓임. 여기서 "이 날 할 공부 추가"(`addTask`, 고른 과목으로), "기록하면서 이 과제를 완료로 표시"(`updateTask` + `requestTitleCheck`). 기타도 과제와 이어 붙일 수 있음(`addEtcSession(…, taskId)`). 기타를 고르면 활동 이름(학원·독서 등, 최근 이름 칩)을 적어 기타 기록 label로.
- **학생 관리(`/me/admin/students`, 2026-11-22, 10)**: 사용자 요청 "관리자가 가입한 학생 목록을 확인·관리하고 공부 시간 등을 전부 체크". 목록 = 요약(가입·지금 공부 중·오늘·이번 주 공부한 학생 수) + 닉네임 검색·학년·반·정렬(이번 주·오늘·누적·레벨·최근 공부·최근 가입·학년반) + 줄마다 그림·테두리·Lv·공부 중 점·마지막 공부. 누르면 같은 화면에서 상세(`components/admin/StudentDetail.tsx`, 주소 `?s=닉네임`을 pushState로 남겨 안드로이드 뒤로 가기로 목록 복귀, 목록 검색·정렬 유지): 프로필·레벨·복구 코드 유무·지금 공부 중, 누적/이번 주/오늘/경험치/인강/기타, 과목별 시간·과목 레벨, 워마·플래너·루틴·디데이·문의·그룹, 칭호(회수된 건 줄긋기), **내 통계와 같은 그래프**(`components/stats/StatsView.tsx`로 떼어 냄 — `buildView`·`StatsBody`, `/stats`도 이걸 씀), 최근 기록(지우기 가능 — 4시간 넘음·합계 제외 표시), 관리(닉네임·학년·반·계열 고치기, 복구 코드, 사진 내리기, 계정 삭제 — 관리자 계정은 삭제 칸 없음). 이메일·비밀번호는 안 돌려줌. 개인정보 처리방침에 "관리자는 무엇을 볼 수 있나요?" 추가.
- **공부 통계 더 많은 보기 (2026-12-06)**: `components/stats/CreativeCharts.tsx` — 공부 리듬(요일×시간 점 격자, 가장 뜨거운 칸 점선 고리, 칸 모양은 ChartTheme.cell), 하루 타임라인(최근 최대 14일 24시간 띠·과목 색, 자정 넘으면 다음 줄), 공부 별자리(하루 시계 위 기록 = 별, 각도 = 시작 시각·반지름 = √길이, 같은 날은 선으로), 과목 흐름(주별 과목 구성 가운데 정렬 부드러운 띠 = 스트림그래프), 그리고 「이 기간의 순간들」(가장 늦게까지·가장 일찍 시작·최고의 주·하루 최다 과목·수능 국어 80분 환산). `lib/stats.ts` `rhythmGrid`·`weeklyBySubject`·`highlights`·`minuteOfDay`·`clockText`, `buildView`에 cur·rhythm·barcodeDays·stream·high.
  - **아트로 보기 (2026-12-06 이어서, 사용자: "가독성이 조금 떨어지더라도 창의적이고 아름답게")**: `components/stats/ArtCharts.tsx`, StatsBody 맨 아래 「아트로 보기」 — (공부 나이테·과목 꽃은 사용자가 "불호·그닥"이라 같은 날 뺌, 커밋 0927e32에 있음) 공부 도시(건물 = 하루/31일 넘으면 한 주, 불 켜진 창문 하나 = 5분~10시간 중 알맞은 단위, 창문 색 = 과목 비율, 오늘 건물 안테나 `.art-blink`) · 공부 음파(기간을 96칸으로 나눈 시간 순서 막대를 위아래 거울로, 최고조 표시, 재생 막대) · 공부 행성계(과목 = 행성, 궤도 위 자리 = 그 과목 시작 시각의 원형 평균(위가 0시), 크기 √시간, 위성 = 공부한 날, 꼬리 = 몫). 카드마다 읽는 법 문구.
  - **오늘의 풍경 = 밤 풍경 위젯 (같은 날, 사용자: "공부 도시 같은 새벽 감성이 좋아, 위젯 비율에 맞춰 따뜻한 감성의 창의적 통계를 더, 공부하다 보면 기분 좋아지게")**: `components/scenes/Scenes.tsx` 5장 — 공부 도시(강가 야경, 최근 14일 건물·불 켜진 창문 = 과목 색, **창문 하나 = 20분 고정**(2026-12-07 사용자 요청, 그 전엔 가장 많이 한 날에 맞춰 단위가 바뀜)·강물에 비친 불빛·오늘 건물 빨간 불) · 공부방 창가(창밖 밤하늘, 오늘 공부할수록 밝아지는 스탠드 = 오늘/max(평균, 2시간), 공부 중이면 최대, 이번 주 과목별 책 더미, 메모지에 오늘 시간) · 반딧불 병(최근 7일 유리병 7개, 20분 = 한 마리, 오늘 병은 뚜껑이 열려 날아오름) · 공부 열차(최근 7일 = 객차 7량, 오늘이 기관차 바로 뒤, 창문 불 = 그날 양, 아래 띠 = 그날 최다 과목) · 오늘의 달(2×2, 오늘/최근 평균(없으면 2시간)만큼 달이 참, 다 차면 보름달). 가로 400×190(위젯 4×2)·달 200×200. 하늘은 지금 한국 시각으로 밤·새벽·낮·노을(`phaseOf`). 색은 모든 테마에서 같은 밤 색 — globals.css `.night-scene`의 `--nt-*`와 그 안에서 고정한 `--s-*`. 값은 `lib/scenes.ts` `sceneData(DayStat[], 오늘, now, 공부 중 과목, 연속)`. 통계 화면 맨 아래 「오늘의 풍경」(`SceneGallery`, 기간과 상관없음). **위젯은 같은 그림을 PNG로 구워서**: `lib/sceneRaster.ts`(화면 밖 React 루트에 그림 → `var(--…)`를 `.night-scene` 실제 색으로 바꿈 → `<img>` → canvas → PNG base64, 가로 900×428·달 500×500) → `WidgetSync`가 `WidgetBridge.installed()`로 **놓인 위젯만**, 내용(시각·오늘·14일·공부 중)이 바뀔 때만 구워 `WidgetBridge.scenes({images})` → `SceneWidget.java`가 `files/scene_<key>.png`로 저장(임시 파일 후 바꿔치기)하고 `CityWidget`·`DeskWidget`·`JarsWidget`·`TrainWidget`·`MoonWidget`(`res/layout/widget_scene.xml` ImageView centerCrop, 그림 없으면 "대품타를 한 번 열면 그림이 그려져요")을 다시 그림. 위젯 고르기 화면 미리보기는 `res/drawable-nodpi/scene_preview_*.png`(가짜 데이터로 구운 그림). 그림을 고치면 미리보기도 다시 굽는다(Playwright로 mock 플러그인의 scenes 결과를 저장해 줄임). key는 Scenes.tsx `SCENES`와 SceneWidget 하위 클래스 `key()`를 같게.
  - **움직이는 풍경·위젯 그림 고르기·풍경 모음 (같은 날 이어서, 사용자: "위젯에서 기차가 달리지 않고 반딧불이 움직이지 않아 아쉬워, 배경 반딧불이랑 겹쳐 헷갈려, 위젯은 내가 설정한 통계가 보이도록, 후보를 최소 10개 만들어 검토받아")**:
    - 움직임: 모든 장면이 `t`(0~1, 한 바퀴 `SCENE_LOOP_MS` 4.8초 — 처음 2.4초였는데 사용자 "너무 빨라서 어지러워, 느긋하게"로 늦춤)를 받는다 — 공통 부품 `components/scenes/kit.tsx`(`wave(t,k,위상)`·`flow(t,k,위상)`는 **한 바퀴에 정수 번**이라 끝과 처음이 이어짐, `Sky` 별 반짝임). 기차: 열차는 제자리, 다리 아치(한 바퀴 2칸 = 80)·난간·가까운 언덕(50마다 되풀이, 한 바퀴 50)·물결이 뒤로 흐르고 바퀴살이 돌고 연기가 뒤로 퍼지고 객차가 덜컹. 반딧불: 병 안에서 맴돌며 깜빡, 오늘 병에서 날아오름, **숲의 배경 반딧불은 뺌**. 도시: 안테나 깜빡·강물 흐름·비친 그림 일렁. 창가: 김·커튼·별. 달: 구름·빛. 앱 안은 `AnimatedScene`(보일 때만 IntersectionObserver + rAF 약 24fps, 움직임 줄이기면 멈춤). 움직이는 부분과 안 움직이는 부분을 나눠(useMemo) 다시 그리는 양을 줄였다.
    - 위젯: `lib/sceneRaster.ts` `renderSceneFrames(key, data)`가 t = 0…23/24로 **24장**(**위젯 실제 화소 크기**에 맞춰 — `WidgetBridge.installed()`가 `_v: 3`과 `_px: {key: [가로, 세로]}`(가로 놓기 기준, 그 그림을 띄운 가장 큰 위젯)를 주고, 한 장 42만 화소까지로 줄임(런처가 24장을 한꺼번에 들고 있어 약 40MB). 2026-12-06 사용자 "위젯 화질이 너무 나빠" — 그 전엔 576×274를 늘려 보여서 흐렸다. **잘리지 않게 넣기**(2026-12-07 사용자: "몇 가지가 잘려, 날짜 표시가 너무 하단" — 그 전엔 위젯 비율에 맞춰 위아래를 잘라(slice) 머리글·날짜 글자가 밖으로 나갔다): `toPng`가 그림 전체를 위젯 크기 안에 맞추고, 남는 띠는 가장자리 약 8칸의 평균 한 줄을 늘려 채움(하늘·땅·바탕이 이어져 보임). 통계 그림 틀의 그래프 자리도 아래 여백을 더 둠. **그래도 갤럭시 탭에서 아래가 잘렸다**(같은 날, 런처가 알려 준 크기 `_px`보다 실제 위젯이 더 넓음 → centerCrop이 위아래를 자름) → `SAFE_ASPECT`(가로 1.6~2.7, 정사각 0.8~1.25): 그 비율 어디로 잘려도 남는 가운데 칸 안에 그림을 넣는다(APK 수정 없음). 이어서 **APK도 실제 크기를 읽게**(사용자: "APK를 깔더라도 더 정확히"): `WidgetKit.realDp` — Android 12+는 런처가 주는 방향별 실제 크기 목록 `OPTION_APPWIDGET_SIZES`에서 지금 화면 방향(가로면 가장 넓은 것, 세로면 가장 좁은 것), 그 전 안드로이드는 min/max로 짐작. `installed()` `_v: 4`, `_px` 값의 세 번째 1 = 정확한 크기 → 웹은 여유 ±5%만, `_dbg`("650×275dp")는 「위젯 그림 모음」 맨 아래에 보여 줌(잘림 신고 때 스크린샷으로). 네이티브 그림 위젯(`sizePx`)도 같은 크기를 씀. 굽기 sig에 px가 들어 있어 방향을 바꾸고 앱을 열면 다시 굽는다. **두 번째 손질**(사용자: "촛불 왜 더 잘려, 다른 것도 너무 작아" — 첫 손질은 캔버스를 알려 준 비율로 굽고 그 안 1.6~2.7 칸에 넣어 그림이 위젯의 약 70%로 작아졌고, 위아래 띠가 탁자 색으로 늘어나 잘린 것처럼 보였다): `sceneBand(wide, px)`가 실제 비율이 있을 법한 범위 [lo, hi]를 정하고(정확한 크기면 ±5%이되 위젯이 그림보다 넓으면 lo = 그림 비율, 짐작이면 가로 [min(짐작, 2.105), max(짐작×1.3, 2.8)]·정사각 [min(짐작, 0.9), 1.25]), **캔버스를 hi 비율·위젯 높이로** 굽고 그림은 가로 h·lo 안에 높이를 꽉 채워 넣는다 → centerCrop이 양옆만 잘라 위젯 높이가 그림으로 꽉 찬다. 같은 날 셋째: 촛불은 탁자 앞판이 그림 아래 끝까지 이어져 잘린 것처럼 보여서 **벽에 건 선반**(받침 두 개, 아래는 벽)으로 바꿈. 2×2 「공부 행성계」는 글자·행성이 너무 작아 `SubjectOrbits compact`(바깥 궤도까지만 잘라 보기, 행성 1.45배·글자 14, 과목 이름만, 글자가 다른 글자·행성과 겹치면 아래로 비킴, 0시·12시 글자 뺌), 정사각 통계 틀의 그래프 자리를 아래로 넓힘. **넷째 — 가로 기준(사용자: "태블릿 세로를 기준으로 만들어서 그런 거 같아, 가로 기준으로, 내 탭은 갤럭시 탭 S9 FE+")**: S9 FE+(2560×1600) 가로 홈 화면의 4×2 위젯은 약 832×352px = 416×176dp(2.36:1), 2×2는 약 352×352px인데 가로 그림은 400×190(2.1:1)이었다 → `kit.tsx` `PAD`(24)·`FW`(448): 그림 자리는 0~400 그대로 두고 보이는 틀(viewBox)을 `-24 0 448 190`으로(`svgAttrs`·MoreScenes `svgProps`·Scenes.tsx 루트), 하늘(`Sky`·`BrightSky`)·땅·물·언덕·선로 같은 배경은 -PAD~400+PAD까지 그린다(새 장면도 이렇게). 통계 그림 틀은 그냥 448×190(그래프 `w`도 1.125배). 굽기 그림 비율 `FW/SH`, 크기를 모를 때 기본도 2.36:1. 시험: 42장을 832×352·352×352(정확한 크기)로 구워 양옆 빈틈 없음, 사용자 홈 화면 스크린샷 위에 얹어 확인. **WebP 0.95**(파일 이름은 .png 그대로, 안드로이드가 내용을 보고 읽음), 한 장씩 쉬어 가며)을 굽고 — ViewFlipper 200ms(한 바퀴 4.8초). `_v: 2` APK에는 크기 없이 576×274 32장(150ms) → `WidgetBridge.scenes({frames:{key:[…]}})` → `SceneWidget.saveFrames`가 `files/scenes/<key>/f0…23.png`(임시 폴더 후 바꿔치기, 장 수·버전은 prefs `daepumta_scenes`) → `widget_scene.xml`의 **ViewFlipper(autoStart, 150ms)** 에 `widget_scene_frame.xml` ImageView 16개. 그림은 비트맵이 아니라 **FileProvider content:// 주소**(`res/xml/file_paths.xml` `files-path scenes/`, `?v=버전`으로 캐시 깨기)로 넘기고 런처(HOME 앱, 매니페스트 `<queries>`)에 읽기 권한을 준다 — 16장 비트맵은 위젯 갱신 크기 제한(약 1MB)을 넘으므로. 실패하면 첫 장을 비트맵으로. 예전 APK(`installed()`에 `_v` 없음)에는 한 장(`images`)만 보낸다. 공부 중이면 5분 단위로만 다시 굽는다(`WidgetSync`, 앱으로 돌아올 때도 확인).
    - 그림 고르기: 밤 풍경 위젯 5종 모두 `android:configure=SceneConfigActivity` + `widgetFeatures="reconfigurable|configuration_optional"` — 위젯을 길게 눌러 「설정」(Android 12+, 놓을 때는 기본 그림), Android 11 이하는 놓을 때 고르기. 목록은 웹이 `WidgetBridge.catalog({items})`로 넘긴 `components/scenes/registry.ts` `ALL_SCENES`(풍경 28장 + 통계 그림 13장, 가로/정사각 모양이 맞는 것만), 위젯마다 prefs `scene_for_<id>`. `installed()`는 위젯들이 고른 key 개수 + `_v: 2`. 아직 안 구운 그림을 고르면 앱을 열어 굽게 한다. 누르면 그 그림의 `path`로.
    - **풍경 28장 (후보에서 사용자가 고름, 같은 날 — 처음 29장, 2026-12-07 사용자 "등대 걍 삭제"로 등대와 밤바다를 뺌)**: 사용자: "물고기·해바라기·텃밭·모래성·연·무지개·계주·열매·비 오는 오후·오늘(의 케이크)·관람차·자전거·한옥·열기구 빼고 지워, 처음 만든 밤 카테고리는 남기고, 작은 사이즈도 남겨". 그래서 지운 것: 해돋이 산맥·새벽 빵집·물안개 호수·새벽 철새·벚꽃길·노을 요트(그 전에 출발 전광판·별바다 고래·해파리). 남긴 것 — 처음 5장(`Scenes.tsx`, 통계 「오늘의 풍경」에 바로) + `MoreScenes.tsx`(밤 7: 풍등 축제·모닥불 캠핑·오로라·눈 오는 마을·촛불·모래시계 2×2·스노우볼 2×2 / 새벽 열기구 / **수족관** = 오늘 20분마다 물고기(12시간 기준·하루 단위로 바꿈, 아래), 색 = 과목, 오늘 태어난 건 반짝) + `BrightDawn.tsx` 창가 새싹(2×2, 잎 = 연속, 꽃 = 오늘 평균) + `BrightDay.tsx` 해바라기 밭(14일)·과목 텃밭(오늘 과목 3시간 = 한 포기)·여름 바다(모래성 = 오늘, 발자국 = 연속)·연날리기(과목 높이)·비 갠 뒤 무지개(띠 길이 = 과목)·운동장 계주(레인 = 과목)·과목 열매나무(오늘 20분 = 열매)·비 오는 오후(책 = 오늘 그 과목 2시간)·오늘의 케이크(2×2, 층 = 오늘 과목, 촛불 = 연속)·눈사람(2×2) + `BrightDusk.tsx` 노을 관람차(**12칸 = 오늘**, **1시간마다**(12시간 기준, 아래) 맨 위부터 시계 방향으로 한 칸씩 켜짐(색 = 오늘 과목 비율), 다음 칸은 채운 만큼 차오름, 12칸(12시간)을 채우면 전구가 모두 켜짐 — 2026-12-07 사용자 요청, 그 전엔 14칸 = 최근 14일)·노을 자전거길(리본 = 오늘 과목)·한옥 마을 노을(감 = 오늘 30분, 초롱 = 7일). 목록 `components/scenes/registry.ts`(`ALL_SCENES`·`MORE`·`MOODS`, 모두 `mood` 있음, "후보" 표시 없음 — 위젯 설정에도). 화면 **`/stats/scenes` 「풍경 모음」**(`SceneReview`, 새벽·낮·노을·밤으로 묶고 번호, 「내 기록/예시」 — 예시는 `lib/scenes.ts` `sampleSceneData`, 저장 안 함), 통계 「오늘의 풍경」 아래 「풍경 N장 더 보기」 링크. 공통 `kit.tsx` `BrightSky`(light dawn·day·dusk — 지금 시각과 상관없이 그 시간대 하늘)·`Cloud`·`unitColors`·`SW/SH/SQ`·`svgAttrs`·`todayLevel`(공부 중이면 1, 빛·밝기용)·`todayRatio`(「몇 %」 글자용 — 공부 중이어도 안 올림), `Header tone="day"`. 색 토큰 `--dy-*`(`.night-scene` 안, 모든 테마 같은 색). 위젯이 이제 없는 그림을 골라 두었으면 `SceneWidget.sceneFor`가 그 위젯 기본 그림으로.
    - **통계 그림 13장 (같은 날 이어서, 사용자: "풍경 말고 예전에 만든 통계들도 위젯에 추가하고 싶어, 걔들도 좋던데")**: `components/scenes/StatScenes.tsx` `STAT_SCENES`(mood `stats`, `still: true`) — 공부 통계(/stats) 그래프를 그대로 쓰고 위젯 틀(`Frame`: 바탕·제목·한 줄 설명 + 안쪽 `<svg>` 자리)에 넣음. 가로: 이번 주 과목(도넛+막대, 통계 화면 것은 목록이 HTML이라 SVG로 다시)·날짜별 공부(14일)·하루 타임라인(7일)·공부 리듬(4주, `RhythmSvg`로 그림만 떼어 냄)·요일별 평균·주별 추세(12주)·과목 흐름(12주)·공부 음파(4주)·한 달의 도시(31일) / 정사각: 공부 별자리·공부 행성계·24시간 시계·과목 균형. 위젯 비율에 맞추려고 `DailyStack`·`WeeklyTrend`·`SubjectStream`·`StudyWave`·`StudyCity`에 `w`(도시는 `h`도) 속성을 더함(기본값은 예전 그대로). 색: 그래프가 쓰는 테마 토큰을 **`.stat-scene`(globals.css)이 밤색으로 고정**(root svg 클래스, 과목 색은 바깥 `.night-scene`), 굽기 probe가 `night-scene stat-scene`. 데이터: `SceneData.st = {today, recs}`(최근 16주 기록, `sceneData(…, recs)` — WidgetSync는 이미 읽은 16주, 풍경 모음은 16주를 읽음, 예시는 `sampleRecs`). 움직임 없음 → `renderSceneFrames`가 `still`이면 **PNG 한 장**(100만 화소까지라 글자가 선명), 앱 안에서도 rAF 없이 그림. **APK 수정 없음** — 위젯 「설정」 목록(catalog)에 앱을 한 번 열면 생김. 화면 이름은 「위젯 그림 모음」, 통계 링크 「위젯 그림 N장 더 보기」.
    - **시간대 풍경 (2026-12-07, 사용자: "위젯에서 시간에 따라서 바깥 낮과 밤 풍경이 달라지도록")**: 모든 풍경이 지금 한국 시각의 시간대(`phaseOf` — 새벽 4~7·낮 7~17·노을 17~20·밤)에 맞춰 바깥이 바뀐다. 방법은 색 토큰: globals.css `.night-scene[data-ph="night|dawn|day|dusk"]`(와 자손 `[data-ph]`) 네 묶음이 `--dy-*`(낮 풍경)·`--nt-*`(밤 풍경)를 바꾼다(밤 = 낮 풍경의 하늘이 밤하늘·해 → 달·별(`--dy-star-op`, `BrightSky`가 모든 하늘에 별을 그림)·바깥 색을 어둡게·글자는 밝은 글자+어두운 테두리 / 낮 = 밤 풍경의 건물·바다·산을 낮빛으로 / 새벽·노을 = 물들이기). 풍경 글자는 `--dy-text`·`--dy-text-2`·`--dy-text-line`(그림 색 `--dy-ink`와 따로). 그림 svg 루트의 `data-ph`가 바깥 것보다 앞선다 → 늘 밤인 그림(오로라·스노우볼·오늘의 달·모래시계, registry `night: true`, 루트에 `data-ph="night"`, 달·모래시계 `Sky`는 `PHASE_HOUR.night`)은 바뀌지 않는다. 화면: `SceneGallery`·`SceneReview` figure에 `data-ph={phaseOf(hour)}`, 「위젯 그림 모음」에 「지금·새벽·낮·노을·밤」 미리 보기(`PHASE_HOUR` = 밤 23·새벽 5·낮 12·노을 18시로 hour를 바꿈). 굽기: `lib/sceneRaster.ts` probe에 `data-ph`. **위젯**: APK `_v: 5`면 `WidgetSync`가 움직이는 풍경을 시간대 네 벌 `<key>--night|dawn|day|dusk`로 굽고(지금 시간대 먼저, 공부 중이면 다른 시간대는 30분에 한 번만, 통계·인강·늘 밤인 그림은 한 벌), `SceneWidget`이 그릴 때 `phaseNow()`로 그 벌을 고르고(`folderKey` — 없으면 한 벌짜리·다른 시간대) 다음 경계(4·7·17·20시 + 5초)에 AlarmManager `set(RTC)`로 다시 그린다 → 앱을 안 열어도 바뀜. 플러그인 `scenes()`는 `city--day` → `city` 위젯을 다시 그림. 예전 APK(`_v` 4 이하)는 한 벌(앱을 연 시각의 시간대)만.
    - **채움 기준 12시간 (2026-12-07, 사용자: "공부 별로 안 했는데 다 채워지니까 동기부여가 안 돼, 12시간 이상을 해야 끝까지 가도록")**: 그 전엔 내 최고 기록·평균에 맞춰 늘이거나 공부 중이면 최대로 올려서 금방 꽉 찼다 → `kit.tsx` `FULL_SEC`(12시간)·`fullness(sec)`, `todayLevel`·`todayRatio` = fullness(오늘). **하루짜리**(달·모래시계·스탠드·도시 건물(창문 36개 = 20분×36)·반딧불 병(36마리)·열차 창문·해바라기·풍등·촛불·눈 마을·열기구·스노우볼·한옥 초롱·노을 관람차(**한 칸 1시간**, 12칸))는 그날 12시간, **과목별**(연·무지개·계주·텃밭(3시간마다 한 포기)·케이크 층·책 더미·오로라·열기구·비 오는 오후 책(2시간마다))은 **오늘** 그 과목 12시간, 수족관·열매나무는 **오늘 20분마다 하나, 36개 = 12시간**(막 생긴 3개가 반짝). 같은 날 이어서 사용자: "일주일 모으는 그림을 전부 하루 단위로" → 이번 주(weekSec·weekBy)를 모으던 그림은 모두 오늘(todaySec·todayBy)로 바꿨다(처음엔 이번 주 기준·84시간). 하루가 한 칸인 그림(반딧불 병·열차·촛불·눈 마을·등대 배·도시·해바라기·풍등·한옥 초롱)은 칸마다 그날이라 그대로 두고 머리글만 오늘 숫자로(오늘 반딧불 N마리, 열차 「오늘 h:mm」). 공부방 창가 메모 아래 줄 = 「12시간까지 h:mm」. 한옥 감 = 30분마다(24개). 공부 중이면 최대로 올리던 것은 없애고 **지금 공부 중인 시간을 오늘에 더한다**(`sceneData(…, runSec)` — 순위 과목·4시간 이하만, WidgetSync는 `study.elapsed`, 앱 안 그림은 1분 단위). APK `RingWidget`도 12시간이면 한 바퀴(`WidgetArt.ring(by, total, goal…)`, 다 채우면 바깥 초록 줄, 글자 「12시간의 N%」) — 이건 APK를 다시 깔아야 바뀐다.
    - **인강 그림 7장 (2026-12-07, 사용자: "인강탭도 위젯으로 만들어줘")**: `components/scenes/LectureScenes.tsx` `LECTURE_SCENES`(mood `lectures` — 「위젯 그림 모음」 맨 아래 「인강」, `still`, 통계 그림의 `Frame`을 같이 씀, path `/lectures`) — 가로: 완강 레이스(커리 4개까지 트랙·남은 강·예상 완강일·목표 페이스 주황 눈금·체크 깃발, 듣는 중 먼저·최근에 들은 순)·날짜별 인강(14일 강 수를 커리 과목 색으로 쌓기+평균 점선)·인강 잔디(16주+연속·이번 주·합계)·순공 vs 인강(8주 거울 막대, 순공 = `.stat-scene`의 `--study` 하늘색) / 정사각: 커리 진도(가장 최근에 들은 듣는 중 커리의 고리·예상 완강일·목표 대비)·오늘의 인강(오늘 강 수 크게+7일 막대)·진도 모자이크(칸 = 1강). 계산은 `lib/lectures.ts` `courseStats` 그대로. 데이터 `SceneData.lec = {courses, logs, sessions}`(`LecturePack`, lib/scenes.ts) — `WidgetSync`가 16주 기록을 읽을 때 `loadLecturePack(기록)`(커리·강 수를 읽고 기록 중 인강만, 12 전 DB면 null → 「아직 등록한 커리가 없어요」), 굽기 sig에 커리·강 수가 들어감. 강 수는 공부 기록이 아니라 study.version이 안 바뀌므로 `lib/lectures.ts`가 커리·강 수를 바꿀 때 `LECTURES_CHANGED` 이벤트 → WidgetSync가 캐시를 버리고 1.5초 뒤 다시 굽는다. 「예시」는 `sampleLectures`(커리 4개, 하나는 완강). **APK 위젯 2종 추가**: `LectureWidget`(「대품타 인강」 4×2, 기본 `lec-race`, code 55)·`LectureRingWidget`(「대품타 인강 진도」 2×2, 기본 `lec-ring`, code 56) — SceneWidget 하위 클래스라 길게 눌러 「설정」에서 다른 그림(인강 그림 포함 모든 그림)으로 바꿀 수 있음, `SceneWidget.all()`·매니페스트·`res/xml/widget_lecture*_info.xml`·strings·미리보기 `scene_preview_lecture*.png`(예시 데이터로 구운 그림). 예전 APK도 밤 풍경 위젯 「설정」에서 인강 그림을 고를 수 있다(앱을 한 번 열면 목록에 생김).
- **안드로이드 홈 화면 위젯 (2026-12-06, 사용자: "갤럭시 패드 위젯에 대품타 화면")**: APK에만 있다(PWA·아이폰은 안 됨). `android/…/StudyWidget.java`(AppWidgetProvider, RemoteViews) + `res/layout/study_widget.xml`(오늘 순공 큰 글씨·이번 주·오늘 인강, 공부 중이면 흐르는 `Chronometer`, 과목별 `ProgressBar` 6줄, 디데이·오늘 과제·오늘 들은 강, ▶타이머·플래너·인강 버튼) + `res/xml/study_widget_info.xml`(기본 4×2, 늘리고 줄이기, 30분마다 다시 그림) + 매니페스트 receiver. 웹 → 위젯: 로컬 Capacitor 플러그인 `WidgetBridgePlugin`(`MainActivity`가 `registerPlugin`) — `components/WidgetSync.tsx`(layout, `Capacitor.Plugins.WidgetBridge`가 있을 때만)가 시작·정지·기록 변화·앱 벗어날 때·5분마다 JSON을 넘기면 SharedPreferences `daepumta_widget`에 저장하고 위젯을 다시 그림. 날짜가 바뀌었는데 앱을 안 열었으면 오늘 숫자 0 + "앱을 열면 새로 고쳐져요". 폭 250dp 아래면 과목 막대, 높이 140dp 아래면 아래 줄 숨김. 버튼은 extra `widget_path` → `MainActivity`가 연다(아래 「위젯 → 앱 빨리 열기」). **APK를 다시 만들어 깔아야** 생긴다(Actions가 `android/**` 바뀌면 자동 빌드). 이 환경엔 Android SDK가 없어 Actions 빌드 결과로 컴파일을 확인한다.
  - **위젯 5종 더 (2026-12-06 이어서, 사용자: "위젯에 공부 데이터 시각화, 지금 위젯은 그대로 두고 추가, 종류도 더")**: 기존 StudyWidget은 손대지 않음(몸통 클릭만 아래 RESUME). 공통 `WidgetKit.java`(JSON 읽기·KST·`fresh`·`daysSince`·`hm`·`open`·`sizePx`(위젯 dp × 밀도, 최대 1000×700px)·`updateAll`(모든 종류 다시 그림 — 플러그인이 부름)·추상 `ArtWidget`) + 그림 `WidgetArt.java`(RemoteViews는 그림을 못 그려서 Canvas 비트맵 → ImageView, 색은 앱 기본 다크 테마): **이번 주 그래프** `WeekWidget`(최근 7일 과목별 누적 막대 + 평균 점선, 4×2) · **오늘 링** `RingWidget`(과목 조각 링 + 바깥 줄 = 지난 14일 공부한 날 평균 대비 %, 공부 중이면 흐르는 시계, 2×2) · **공부 잔디** `GrassWidget`(16주 × 7줄 4단계 진하기, 오늘 테두리, 🔥연속 일수, 앱을 안 연 날만큼 빈 칸을 붙임, 4×2) · **디데이** `DdayWidget`(가까운 것 크게 + 다음 2개, 지난 날만큼 숫자를 줄임, 2×2) · **빠른 시작** `QuickWidget`(과목 6개 버튼 → `/timer?start=과목`이면 그 과목 타이머가 바로 시작, 시간 직접 입력·플래너, 공부 중이면 시계, 4×2). 레이아웃 `res/layout/widget_*.xml`, 정보 `res/xml/widget_*_info.xml`, 이름 `strings.xml` `widget_*_name/desc`, 매니페스트 receiver 5개. 웹이 넘기는 값 추가(`lib/widget.ts` `WidgetData`): `days7`(label·by 6개·total)·`heat.secs`(16주 전 월요일~오늘)·`streak`·`avg14`·`ddays`(3개) — `WidgetSync`가 `loadSessionsSince`로 16주를 읽어(10분 캐시, 기록이 바뀌면 다시) `dailySeries`·`streaks`로 계산.
  - **위젯 → 앱 빨리 열기 (같은 날, 사용자: "위젯 눌러서 앱 들어갈 때마다 로딩이 거슬려")**: 예전엔 켜 둔 앱도 `loadUrl`로 페이지를 통째로 다시 불러왔다. 이제 ① 켜 둔 앱: `MainActivity.onNewIntent`가 `evaluateJavascript`로 `window.__dpNav(path)`(`components/NativeBridge.tsx`, layout — Next 라우터 `router.push`, 페이지 안 다시 불러옴)를 부르고, 위젯 몸통(`MainActivity.RESUME`)은 아무것도 안 함 = 보던 화면 그대로 ② 꺼진 앱: `onCreate`가 `서버 주소 + 경로 + ?from=widget`을 열고 `AuthProvider`가 `from=widget`이면 시작 로고 최소 1.8초를 건너뛰고 주소에서 지운다(시험: 2.7초 → 0.36초) ③ 빠른 시작: `__dpNav('/timer?start=국어')`는 과목을 `window.__dpPendingStart`에 맡기고 `dp-quick-start` 이벤트 + `/timer`로, `StudyTimer`가 받아(또는 주소의 `?start=`) 공부 중이 아니면 바로 시작하고 주소에서 지움. 이미 공부 중이면 그대로(실수로 눌러도 기록이 안 끊김).
- **공부 통계(`/stats`, 2026-11-22)**: 내정보 메뉴·홈 "이번 주 합계" 카드에서. 내 기록을 `loadSessionsSince`(1000줄씩 나눠 받음)로 읽어 브라우저에서 계산(`lib/stats.ts`, 순위 기준·KST·시작한 날). 기간 1주/1달/3달/1년(지난 같은 기간과 % 비교). 숫자 10개(총·하루 평균·공부한 날·꾸준함 점수 = 공부한 날 비율 60% + (1−변동계수) 40%·연속·집중도·한 번 평균·최장 기록·최고의 날·평균 시작 시각+시간대 성향) + 그래프 8개(`components/stats/Charts.tsx`, SVG 직접): 날짜별 과목 누적 막대(62일 넘으면 주별)+평균선, 과목 도넛, 과목 균형 레이더, 요일별 평균, 24시간 시계(시간대), 잔디 히트맵(4분위 진하기, 최소 16주), 주별 추세+4주 이동 평균, 한 번 길이 분포. **테마별 모양** `lib/chartTheme.ts`: 기본 둥근 모양 / 국어 「공부 일지」 붓 선·낙관 칸 / 영어 「Study Ledger」 잉크 선·마름모·잉크 점 / 수학 「공부 데이터 분석」 작도 보조선·십자·각진 칸 / 과학 「공부 실험 노트」 빛나는 선·육각 칸 / 사회 「공부 지도첩」 점선 경로·지도 핀·점 지도 / 역사 「공부 실록」 금빛 두 줄·엽전 칸
- 비밀번호 찾기(`/login/reset`, 복구 코드)·복구 코드 만들기·비밀번호 바꾸기(`/me/security`), 홈에 "복구 코드 만들어 두세요" 안내(코드 없을 때만)
- 계정 삭제(`/me/delete`)
- 스터디그룹(`/groups`): 만들기·코드로 참여·공유, 그룹 안 이번 주 순위(과목별, 오늘 시간, 공부 중), 방장 설정(이름·코드 새로 만들기·내보내기·지우기), 나가기. 순위 화면 아래 "스터디그룹 순위 보기" 링크
- 칭호(`/me/titles`): 64개(과목 레벨 24·과목 1,000시간 전설 6·스페셜 9 포함), 등급별 목록·진행도·대표 칭호 달기/떼기, 새 칭호 토스트. 순위·그룹 순위·내정보에 그림과 칭호 표시
- 프로필 사진(`/me/avatar`): 사진 올리기(320px로 줄임) 또는 그림 24개 × 색 8개, 대표 칭호 등급 테두리. 관리자 사진 검토(내리기·계정 삭제)
- 프린트 아카이브(`/prints`, 홈 카드·내정보): 관리자 업로드(여러 파일), 학년·분류·과목·검색 필터, 열기·내려받기. 로딩 화면에 Print Archive 로고
- 테마(`/me/theme`): 8개 + 시스템 설정, 미리보기 카드. APK에서는 Capacitor `SystemBars.setStyle`로 상태바 글자색도 바꾸려 시도(실기기 미확인)
- 홈 공지 배너(가짜 "간식 나눔" 등)는 사용자 요청으로 **삭제**함 (`EventBanner`, `lib/mock.ts`의 events)

**아직 가짜 / 준비 중** (`lib/mock.ts` 등)
- `/words/add`(직접 입력), `/words/scan`(사진 스캔) — 화면만
- 오프라인 기록 임시 저장 없음, 수행평가(반장 등록) 없음, 알림 없음

**확인된 상태 (2026-11-21, 공개 키로 실제 DB 확인)**
- 01~08 모두 적용됨(사용자가 2026-11-21 실행, `my_level`·`word_progress`·`sessions.detail` 42501, `character_skin` 42703). **09-admin-titles와 다시 고친 04는 커밋 "관리자 칭호 관리" 이후 실행 필요** → 확인: `POST /rest/v1/rpc/admin_list_titles`가 `PGRST202`면 아직.
- 2026-11-21에 Supabase 무료 프로젝트가 일시 정지돼(주소 DNS 없음) 사용자가 Restore함 → 오래 안 쓰면 또 멈춘다.
- Next.js 16.4.2 → 16.4.6으로 올림(2026-11-21, 알려진 보안 취약점, 사용자 허락). Next.js가 에이전트 환경에서 보안 업데이트가 나오면 `npm run build` 첫 실행을 멈추고 안내한다 → 사용자에게 물어보고 올릴 것. `npm audit --omit=dev`는 0개(남은 건 린트 도구 쪽 moderate).

**예전 확인 (2026-11-06)**
- **08-levels는 커밋 "레벨·닉네임 테두리" 이후 실행 필요**(06 다음에) → 확인: `POST /rest/v1/rpc/my_level`이 `PGRST202`면 아직. 실행 전에는 레벨 "준비 중", 순위에 테두리 없음.
- **07-words는 커밋 "워마 암기" 이후 실행 필요** → 확인: `GET /rest/v1/word_progress?select=word_id&limit=1`이 `PGRST205`면 아직, `42501`이면 됨. 실행 전에도 워마는 돌아간다(기기 저장 + 화면에 안내).
- 적용됨: 01~05 전부(`my_titles`·`prints`·`admin_list_photos`가 42501). **06-subjects는 커밋 "세부 항목·계열·인강" 이후 실행 필요** → 확인: `GET /rest/v1/sessions?select=detail&limit=1`이 `42703`(열 없음)이면 아직, `42501`이면 됨. 실행 전에도 앱은 돌아간다(예전 start_session·과목 이름으로 대체, 세부 항목·인강·계열 저장만 안 됨).
- 실제 Supabase에 `schema.sql`(커밋 d2da6e1)이 끝까지 실행됨: `tasks`·`routines`·`ddays`·`planner_days`, `sessions.label`, 과제를 받는 새 `start_session` 모두 있음. (아래 줄로 대체: 조각별 확인)
- **커밋 "사진 프로필·프린트 아카이브" 이후 `schema.sql` 다시 실행 필요** (Storage 버킷 avatars·prints와 정책, prints 테이블, 관리자 함수). 확인: `GET /rest/v1/prints?select=id&limit=1` → `PGRST205`면 아직.
- **커밋 "칭호·프로필 그림" 이후 `schema.sql` 다시 실행 필요**. 확인: `POST /rest/v1/rpc/my_titles` → `PGRST202`면 아직. 실행 전에는 칭호 "준비 중", 그림 저장 시 "데이터베이스 업데이트가 필요해요".
- **커밋 "스터디그룹·테마" 이후에도 `schema.sql` 다시 실행 필요** (스터디그룹 테이블·함수). 확인: `POST /rest/v1/rpc/my_groups` → `PGRST202`면 아직.
- **커밋 "문의함·비밀번호 찾기·계정 삭제·보안 강화" 이후 `schema.sql`을 다시 실행해야 한다** — 사용자가 실행했는지 확인. 안 했으면 문의함·복구 코드·계정 삭제가 "준비 중"/"데이터베이스 업데이트가 필요해요"로 나온다. 확인: publishable 키로 `POST /rest/v1/rpc/reset_password_with_code` (빈 값들) → `PGRST202`면 아직, `"weak"`면 됨.
- 사용자에게 안내한 것(했는지 확인): 관리자 등록 SQL, 초대코드를 기본값 `DAEGO2026`에서 바꾸기(schema.sql에 기본값이 보임), Supabase Auth 최소 비밀번호 길이 8.
- GitHub 기본 브랜치는 아직 `claude/app-ui-design-nxs7yv` → 사용자에게 Settings → General → Default branch를 `main`으로 바꾸도록 안내함(바꿨는지 다음 세션에서 확인). Vercel은 이미 `main`을 배포.

**다음 할 일 후보** (사용자와 순서를 정할 것)
1. 친구들에게 초대코드를 주고 1주일 써 보게 하기 — 계획서 1단계 완료 기준
2. ① 공부 시간으로 성장하는 캐릭터 → 나중에 재화·스킨 상점 (그림 작업 필요, 계획서 6단계)
3. (완료: 워마 복습 상자·퀴즈 점수 계정 저장) 다음 후보 — 워마 칭호(`title_stats`에 `quiz_…`/외운 단어 수 metric, 06의 함수라 06에서 고칠 것), 스펠링 쓰기 퀴즈
4. NEIS 하루 1회 cron + `school_cache` (문서 6장)
5. 수행평가(반장 등록), 공지(이벤트 배너) 관리자 화면 — 사용자가 보류한 것 포함
6. 스터디그룹 다음 단계 후보: 그룹 목표 시간, 그룹 안 응원/콕 찌르기(알림 필요)

## 7. 테스트 방법 (이 클라우드 환경 기준)

- **브라우저**: Playwright·Chromium이 설치돼 있다 (`PW=$(npm root -g)/playwright`, 브라우저 `/opt/pw-browsers`). `npm run build && npm run start -- -p 3xxx` 후 390×844로 화면을 찍어 확인.
- **NEIS/Supabase에 서버가 접속하려면**: 이 환경의 Node fetch는 프록시를 쓰도록 `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt npm run start …`. (`open.neis.go.kr`, `*.supabase.co`는 사용자가 네트워크 허용함. 외부 프로그램 다운로드는 보안 설정으로 막혀 있다)
- **로그인 화면 이후 테스트**: 실제 Supabase에 계정을 만들지 않고, Playwright `page.route()`로 Supabase 주소의 요청을 가로채 가짜 응답을 준다. 로그인 상태는 localStorage `sb-<프로젝트ref>-auth-token`에 가짜 세션을 넣는다. 테이블·RPC를 흉내 내는 작은 가짜 서버를 테스트 스크립트에 둔다(오류 코드도 실제와 같게: 없는 열 `42703`, 없는 함수 `PGRST202`, 없는 테이블 `PGRST205`, RLS 위반 `42501`).
- **DB 규칙(RLS·함수) 테스트**: 로컬 Postgres 16이 있다. root로는 못 돌리므로 `postgres` 사용자로 `/var/lib/postgresql/` 아래에 클러스터를 만든다(스크래치 폴더는 권한이 바뀌어 크래시 남). Supabase 흉내 SQL을 먼저 실행한 뒤 `schema.sql`을 올리고, `set role authenticated; select set_config('request.jwt.claim.sub', '<uuid>', false);`로 학생을 바꿔 가며 시험:

```sql
-- Supabase 흉내 (역할은 클러스터 공통이라 두 번째 DB부터는 create role 줄을 빼고 실행)
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text, encrypted_password text, updated_at timestamptz);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade);
-- Storage 흉내 (사진·프린트 정책 시험용)
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create function storage.extension(name text) returns text language sql immutable as
  $$ select lower(reverse(split_part(reverse(name), '.', 1))) $$;
grant usage on schema storage to anon, authenticated;
grant all on storage.objects to anon, authenticated;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
```

- psql 파일은 postgres 사용자가 스크래치 폴더를 못 읽으니 `su postgres -c "psql …" < 파일`처럼 표준입력으로 넣는다. pgcrypto는 로컬에도 있다(schema.sql이 `extensions` 스키마에 만든다).
- 스키마 변경 시 업그레이드 경로: `git show <커밋>:supabase/schema.sql`로 예전 버전(97885ae 처음, b944369 디데이, 0f40384 플래너, d2da6e1 한국사·기타, 그 뒤는 `git log --oneline -- supabase/schema.sql`)을 꺼내 각각 올린 DB에 새 전체본을 2번 실행. **조각도** 시험: 사용자 DB와 같은 상태의 예전 버전에 바뀐 조각만 2번 실행, 새 DB에 01→05 순서로 실행 후 아무 조각이나 다시 실행.
- 칭호 테스트: 학생 여럿을 만들고 `insert into sessions (…, started_at, ended_at)`에 `'2026-11-02 23:30+09'`처럼 KST 시각을 직접 넣어 경계·소급·기타 제외·중복을 확인했다. 화면 테스트의 가짜 서버는 schema.sql의 `title_defs` insert 줄을 정규식으로 읽어 쓴다.
- Storage 화면 테스트: 가짜 서버가 `/storage/v1/object/<bucket>/<path>`(업로드, supabase-js는 multipart로 보내고 `cacheControl` 칸 다음에 파일 칸이 온다 → filename 있는 칸을 꺼낼 것), `/object/public/…`, `/object/sign/…`, DELETE를 흉내 낸다. Playwright `setInputFiles`에 한글·띄어쓰기 경로를 주면 조용히 실패 → `{ name, mimeType, buffer }`로 넘긴다.
- **반응형 점검 (2026-11-06)**: 화면 7가지(320·360·390·412 세로, 844×390 가로, 820 태블릿, 1366 PC) × 주요 화면 16개를 Playwright로 열어 `scrollWidth > clientWidth`와 화면 밖으로 나간 요소(가로 스크롤 줄 안은 제외), 글자 넘침을 자동 검사 → 모두 통과. 레이아웃 원칙: 앱은 휴대폰 폭 기준 `max-w-md`(448px) 한 줄을 가운데에 두고, 태블릿·PC에서는 그 줄이 가운데에 놓인다. 로딩 화면은 컨테이너 쿼리(`@container` + `cqw` 단위)로 폭에 비례해 줄어든다. 사라지는 화면(로딩)은 자동 검사에 안 잡히니 응답을 늦춰 따로 잰다. 새 화면을 만들면 320px에서도 확인한다(배지는 `whitespace-nowrap`, 긴 글은 `truncate`/`min-w-0`).
- Next 16은 떠난 페이지를 숨긴 채 DOM에 남겨 둔다 → Playwright 선택자는 `:visible`이나 열린 dialog 안으로 범위를 좁힌다.

## 7-1. 공개 전 점검 (2026-11-22)

- **DB 권한 자동 검사**(로컬 새 DB): RLS 꺼진 public 테이블 없음 / anon이 실행 가능한 함수는 `kst_day_start`·`kst_week_start`·`reset_password_with_code`뿐 / `search_path` 없는 security definer 없음 / 프로필 없는 계정(초대코드 없이 가입만)은 순위 0줄·기록 0줄·타이머 시작 불가 / 남의 프로필·기록 못 읽음 / 공부 과목 기록 직접 쓰기·고치기 RLS로 막힘 / 그룹 순위는 그룹원만 / 관리자 함수는 관리자만. 기본 권한으로 authenticated에 있던 `TRUNCATE`(RLS를 건너뜀)·TRIGGER·REFERENCES를 09 끝에서 거둠.
- **찾아서 고친 버그**: `sessions.user_id`에 기본값이 없어(다른 표는 `default auth.uid()`) **기타 기록 직접 추가가 RLS에 막혀 실패**하고 있었다 → `lib/study.ts` `addEtcSession`이 내 id를 넣는다(SQL 다시 실행 필요 없음).
- 앱: 비밀값 커밋 없음, `dangerouslySetInnerHTML`은 테마 부팅 스크립트 하나, `eval`·`innerHTML` 없음, API 달 파라미터 검사, 오류에 키 안 나감, 배포 사이트 헤더(CSP·HSTS·X-Frame-Options DENY·nosniff·Referrer·Permissions) 확인, `npm audit --omit=dev` 0. CSP `script-src`에 `'unsafe-inline'`이 있다(테마 부팅·Next 인라인 스크립트 — nonce로 바꾸려면 cacheComponents와 같이 손봐야 함).
- 화면: 7가지 크기(320·360·390·412·가로·태블릿·PC) × 30개 화면(기본 다크) + 10개 테마 × 320·390 × 30개 화면을 Playwright로 열어 가로 넘침·화면 밖 요소·글자 넘침·JS 오류를 자동 검사(스크래치 `full-sweep.cjs`, 검사가 진짜 잡는지 일부러 넓은 상자를 넣어 확인).
- 아직 미리보기뿐인 워마 "사진 스캔"·"직접 입력"은 허브에서 누를 수 없게 하고, 그 화면에 "저장되지 않아요" 안내를 붙임.

## 8. 구현하며 알게 된 함정

- Tailwind 클래스 충돌: 기본 클래스가 있는 부품에 같은 속성을 덮어쓰면 안 먹는다. `Card`는 `flush`(안쪽 여백 없음), `PrimaryButton`은 `tone`(accent/live/danger) 속성을 쓴다.
- `<form>` 안의 `<button>`은 기본이 submit — 선택 버튼(`Segmented` 등)은 `type="button"`.
- 렌더 중 `Date.now()`·`new Date()` 금지(빌드 프리렌더·린트 규칙). 브라우저에서만 정하고(`useEffect`/`setTimeout`/`useSyncExternalStore`), "오늘"이 필요한 API Route는 `await connection()` 후 계산.
- 린트 `react-hooks/set-state-in-effect`: effect 안에서 바로 setState 하지 말고 key로 다시 그리거나 콜백에서.
- 한국 날짜는 `lib/dday.ts`의 `kstToday()`, `lib/neis.ts`의 `kstYmd()`, `lib/study.ts`의 `kstDayStart()/kstWeekStart()`를 쓴다 (Vercel 서버는 UTC).
- Supabase 오류는 `lib/supabase.ts`의 `koreanError()`로 학생용 문장으로 바꿔 보여 준다.
