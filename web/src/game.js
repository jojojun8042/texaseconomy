// 여러 화면이 같이 쓰는 것: 내 정보(me), 지도(world), 행동하기(act), 화면 열기(go), 칸 고르기(choose)
import { createContext, useContext } from 'react';

export const Game = createContext(null);
export const useGame = () => useContext(Game);
