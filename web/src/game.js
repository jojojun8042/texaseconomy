// 여러 화면이 같이 쓰는 것: 내 정보(me), 지도(world), 행동하기(act), 화면 열기(go), 칸 고르기(choose)
import { createContext, useContext } from 'react';
import { RULES } from '../../shared/rules.js';

export const Game = createContext(null);
export const useGame = () => useContext(Game);
// 지금 쓰는 규칙 숫자들. 서버는 처음과 달라진 것만 보내 준다. 연습 나라에서는 늘 처음 숫자다
export const useRules = () => ({ ...RULES, ...useGame().me.rules });
