# 텍사스 이코노미

공부한 시간이 나라 예산이 되는 경제 게임이에요. 주소는 economy.texaschess.kr이에요.

## 폴더

| 폴더 | 하는 일 |
| --- | --- |
| `shared` | 게임 규칙. 돈, 지수, 랜드마크, 주식, 전투 계산이 있고 서버와 화면이 같이 써요 |
| `worker` | 게임 서버(Cloudflare Workers). 모든 행동을 판정하고 저장해요 |
| `web` | 화면(React, MapLibre). Cloudflare Pages에 올려요 |
| `scripts` | 땅값과 랜드마크 칸 파일을 만드는 도구 |

## 내 컴퓨터에서 켜 보기

터미널 두 개를 열어요.

```
cd worker && npm ci && npx wrangler dev --var DEV_AUTH:1
cd web && npm ci && npm run dev
```

`http://localhost:5173/?dev=아무이름`을 열면 로그인 없이 시험할 수 있어요. 뒤에 `&skip=8`을 붙이면 8일 뒤가 돼요.

## 시험

```
node --test shared/*.test.js worker/test/*.test.js web/src/*.test.js web/test/*.test.js
```

## 처음 배포할 때 필요한 것

1. 저장소 Settings > Secrets and variables > Actions의 Secrets에 `CLOUDFLARE_API_TOKEN`을 넣어요. 토큰으로 볼 수 있는 계정이 여러 개일 때만 `CLOUDFLARE_ACCOUNT_ID`도 넣어요.
2. [주식시세정보](https://www.data.go.kr/data/15094808/openapi.do)와 [증권상품시세정보](https://www.data.go.kr/data/15094806/openapi.do)(KODEX 200용)를 공공데이터포털에서 각각 활용신청하고, 받은 인증키를 같은 곳에 `DATA_GO_KR_KEY`로 넣어요. 두 신청의 인증키는 같아요. 없으면 주식 가격만 비어 있어요.
3. Firebase 콘솔 > Authentication > 설정 > 승인된 도메인에 `economy.texaschess.kr`을 더해요.
4. 배포할 때 Cloudflare Pages에 `economy.texaschess.kr`을 등록해요. 도메인 회사에서는 CNAME `economy`를 `texaseconomy.pages.dev`로 한 번 연결해요.

플래너는 동의한 사람의 것만, 동의한 때부터 이 사이트에 공부 시작과 끝을 알려 줘요. 처음 공지에서 12월 29일부터 보내는 데만 동의한 사람은 29일 0시부터예요. 2026년 12월 30일 새벽 5시부터는 타이머로 확인된 시간만 돈으로 쳐요. 켜지는 때는 `worker/src/world.js`의 `VERIFY_FROM`이에요. 급하게 옮길 때는 저장소 Variables에 `VERIFY_FROM`을 `2027-01-23T05:00:00+09:00`처럼 넣고 배포를 다시 실행해요. 옮기면 공지, 도움말, 플래너의 안내에 적은 날도 같이 고쳐요.

## 관리자 화면

`economy.texaschess.kr/admin`이에요. 저장소 시크릿 `ADMIN_EMAILS`에 적은 구글 계정(쉼표로 여러 개)으로 로그인해야 열리고, 서버가 요청마다 확인해요. 시크릿을 바꾼 뒤에는 배포를 다시 실행해요.

- 나라 보기, 값과 땅 고치기, 알림 보내기, 이용 정지가 있어요. 한 일은 `admin_log` 표에 남아요.
- 회수와 이용 정지, 기록에 나라를 남기는 것은 공지한 기간이 지나야 켜져요. 켜지는 날은 `worker/src/world.js`의 `LIMITS_FROM`, `NAMES_FROM`이고, 약관과 방침에 적은 날과 같은지 `worker/test/rules-dates.test.js`가 봐요.
- "관계와 거래"에서는 조약, 전쟁, 속국, 항구, 클랜, 대출, 주식 주문을 보고 고쳐요. 규칙은 `worker/src/adminDeals.js`의 `DEALS`에 있어요. 누군가 손해 볼 수 있는 일(`hurts`)은 `Game`에 `dealsFrom`으로 넣은 날부터 켜져요. 그날은 `world.js`의 `DEALS_FROM`이고 이용약관 제15조에 적은 날과 같아요. 관련된 다른 나라까지 기록하는 날은 `OTHERS_FROM`이에요.
- 정지 중에 게임 기록을 지우면 `barred` 표에 회원 식별값과 끝나는 때만 남고, 끝나면 저절로 지워져요. 영구 정지는 지운 날부터 1년이에요.
- "규칙과 공지"에서는 규칙 숫자를 바꾸고, 공지를 올리고, 점검할 때 게임을 멈춰요. 서버 코드는 `worker/src/adminSite.js`예요.
  - 바꿀 수 있는 숫자와 범위는 `shared/rules.js`에 있어요. 새벽 5시에 바뀌고, 나라에 불리해질 수 있는 변경은 7일 먼저 알려요. 계산할 때는 `g.rules`, 화면에서는 `useRules()`로 지금 숫자를 읽어요.
  - 약관 공지는 `web/src/notices.js`에 적고, 관리자가 올린 공지는 `notices` 표에 남아요. 로그인하지 않은 사람은 `GET /api/notices`로 받아요.
  - 점검하는 동안에는 보기, 기록 삭제, 플래너의 공부 시각만 받아요. 정산과 체결은 끝난 뒤에 해요.

- 내 컴퓨터에서는 `npx wrangler dev --var DEV_AUTH:1 --var ADMIN_EMAILS:boss@dev.test`로 켜고 `http://localhost:5173/admin?dev=boss:boss@dev.test`를 열어요.

## 공지 올리기

`web/src/notices.js`의 `NOTICES` 맨 앞에 새 소식을 하나 더하면, 다음에 들어온 사람에게 한 번만 보여요.

## 기획서에 없어서 기본값으로 정한 것

- 전쟁 중에는 행복, 경제, 식량, 치안이 하루 2씩 더 떨어져요.
- 식량이 40 아래면 건강이 1 더, 행복이 30 아래면 치안이 2 더 떨어져요.
- 항구에서 배로 가는 거리는 바다 모양을 따지지 않고 직선으로 300칸까지예요. 같은 땅덩어리 안에서는 배로 갈 수 없어요.
- 물가가 110을 넘으면 넘는 10마다 행복이 1씩 떨어져요.
- 선전포고는 적어도 24시간이 지난 뒤 처음 오는 새벽 5시에 시작돼요.
- 주식은 주문한 뒤에 처음 정해지는 종가(평일 오후 3시 30분)로 체결하고, 주문은 취소할 수 없어요. 종가는 다음 날 들어오기 때문에, 이미 아는 가격으로 사거나 골라서 취소하는 걸 막아요.
- 사기 주문을 넣으면 예상 금액을 맡아 둬요. 국고를 비워도 주문은 없어지지 않고, 돈이 모자라면 살 수 있는 만큼만 사요.
- 빚을 갚을 날에 국고가 모자라면 예금에서 꺼내요. 전쟁 배상금은 국고에서만 내요.
- 기본 땅값은 실제 표준지공시지가의 비율을 50~5,000 TD로 줄인 값이에요.
- 텍사스 랜드의 1포인트는 100/60 TD로 바꿔요(공부 1분의 값이 같아요).

## 주식 시세의 조건

금융위원회가 공공데이터포털에 올린 종가를 써요. 공공누리 제1유형(출처표시)과 저작자표시-동일조건변경허락 조건이라서, 주식 화면과 라이선스 페이지에 출처를 적어 뒀어요. 광고를 붙이거나 돈을 받는 사이트로 바꾸려면, 원자료를 가진 한국거래소에 따로 허락이 필요한지 먼저 확인해요.
