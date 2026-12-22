# 텍사스 이코노미

공부한 시간이 나라 예산이 되는 경제 게임이에요. 주소는 economy.texaschess.kr이에요.

## 폴더

| 폴더 | 하는 일 |
| --- | --- |
| `shared` | 게임 규칙. 돈, 지수, 랜드마크, 주식, 전투 계산이 있고 서버와 화면이 같이 써요 |
| `worker` | 게임 서버(Cloudflare Workers). 모든 행동을 판정하고 저장해요 |
| `web` | 화면(React, MapLibre). Cloudflare Pages에 올려요 |
| `sheet` | 구글 시트로 시세를 시험해 본 파일. 공개 사이트에는 쓰지 않아요 |
| `scripts` | 땅값, 랜드마크 칸, 시트 파일을 만드는 도구 |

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

1. 저장소 Settings > Secrets and variables > Actions의 Secrets에 `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`를 넣어요. 텍사스 랜드에 넣은 것과 같은 값이에요.
2. 주식 시세는 꺼진 채로 배포돼요. Google Finance 안내문이 시세를 저장하거나 다시 보여 주는 걸 금지해서, `sheet/quotes.csv`는 공개 사이트에 연결하지 않아요. 써도 되는 시세를 정한 뒤에 켜요.
3. Firebase 콘솔 > Authentication > 설정 > 승인된 도메인에 `economy.texaschess.kr`을 더해요.
4. Cloudflare Pages의 `texaseconomy` 프로젝트에 사용자 지정 도메인 `economy.texaschess.kr`을 더하고, 도메인 회사에서 CNAME `economy`를 `texaseconomy.pages.dev`로 연결해요.

`VERIFY_FROM` 변수는 플래너가 이 사이트에도 공부 시작과 끝을 알려 주게 고친 뒤에 넣어요. 그때부터 타이머로 확인된 시간만 돈으로 쳐요.

## 공지 올리기

`web/src/notices.js`의 `NOTICES` 맨 앞에 새 소식을 하나 더하면, 다음에 들어온 사람에게 한 번만 보여요.

## 기획서에 없어서 기본값으로 정한 것

- 전쟁 중에는 행복, 경제, 식량, 치안이 하루 2씩 더 떨어져요.
- 식량이 40 아래면 건강이 1 더, 행복이 30 아래면 치안이 2 더 떨어져요.
- 물가가 110을 넘으면 넘는 10마다 행복이 1씩 떨어져요.
- 선전포고는 적어도 24시간이 지난 뒤 처음 오는 새벽 5시에 시작돼요.
- 주식 주문은 취소할 수 없어요. 늦은 시세를 보고 골라 취소하는 걸 막아요.
- 빚을 갚을 날에 국고가 모자라면 예금에서 꺼내요. 전쟁 배상금은 국고에서만 내요.
- 기본 땅값은 실제 표준지공시지가의 비율을 50~5,000 TD로 줄인 값이에요.
- 텍사스 랜드의 1포인트는 100/60 TD로 바꿔요(공부 1분의 값이 같아요).
