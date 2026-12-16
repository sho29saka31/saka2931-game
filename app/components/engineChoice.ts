// 3D ゲームを Unity 版で動かすか、軽い three.js 版で動かすかの選び方(ゲームごとに保存)。
import { UNITY_BUILDS, type UnityGameId } from "../unity/builds";

export type EngineKind = "unity" | "three";
const key = (id: UnityGameId) => `game3d-engine-${id}`;

/** Unity のビルドがあれば Unity 版、なければ three.js 版。ユーザーが選んだほうを優先する。 */
export function loadEngine(id: UnityGameId): EngineKind {
  if (!UNITY_BUILDS[id]) return "three";
  return localStorage.getItem(key(id)) === "three" ? "three" : "unity";
}

/** 選び直してページを読み込み直す(WebGL の画面を2つ同時に持たないように)。 */
export function switchEngine(id: UnityGameId, kind: EngineKind) {
  localStorage.setItem(key(id), kind);
  location.reload();
}

export const hasUnity = (id: UnityGameId) => !!UNITY_BUILDS[id];
