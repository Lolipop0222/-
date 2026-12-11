"use client";

/**
 * 밤 풍경(components/scenes/*)을 PNG로 굽는다 → 안드로이드 위젯 그림 (2026-12-06).
 * 화면에 보이는 SVG와 똑같은 그림이 위젯에 들어간다. 위젯(RemoteViews)은 SVG·CSS 변수를 못 쓰므로:
 *  ① 화면 밖 React 루트에 그려 SVG 글자를 얻고 ② var(--nt-*) 등을 .night-scene의 실제 색으로 바꾸고
 *  ③ <img>로 읽어 canvas에 그린 뒤 PNG base64로.
 * 움직이는 위젯: t = 0, 1/N, … 로 N장을 구워 넘기면 위젯이 ViewFlipper로 넘긴다 — 한 바퀴 SCENE_LOOP_MS 4.8초(앱 안과 같은 빠르기).
 * 새 APK(_v 3)는 24장(SCENE_FRAMES)을 200ms마다, 그 전 APK(_v 2)는 32장을 150ms마다. (2026-12-06 "너무 빨라 어지러워"로 2.4초에서 늦춤,
 * 이어서 "위젯 화질이 너무 나빠" → 위젯 실제 화소 크기에 맞춰 굽고 장 수를 줄여 런처 메모리를 맞춤)
 */

import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { FW, SCENE_FRAMES, SH, SQ, phaseOf, type Phase } from "@/components/scenes/kit";
import { sceneByKey } from "@/components/scenes/registry";
import type { SceneData } from "@/lib/scenes";

/** ph = 시간대 — globals.css의 .night-scene[data-ph] 색(낮 풍경은 밤에 어둡게, 밤 풍경은 낮에 밝게)으로 바꾼다 */
function varResolver(ph: Phase): { resolve: (markup: string) => string; done: () => void } {
  const probe = document.createElement("div");
  probe.className = "night-scene stat-scene"; // 통계 그림(StatScenes)의 --text·--accent 등도 고정 색으로
  probe.dataset.ph = ph;
  probe.style.display = "none";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const cache = new Map<string, string>();
  const resolve = (markup: string) =>
    markup.replace(/var\(--([\w-]+)\)/g, (_, name: string) => {
      let v = cache.get(name);
      if (v === undefined) {
        v = cs.getPropertyValue(`--${name}`).trim() || "#000";
        cache.set(name, v);
      }
      return v;
    });
  // 처음 보는 변수가 나올 수 있어 probe는 굽기가 끝날 때 지운다
  return { resolve, done: () => probe.remove() };
}

/** 움직임 프레임은 WebP(약 4분의 1 크기 — 32장을 앱에서 위젯으로 넘기는 양을 줄임, 안드로이드가 내용을 보고 읽으므로 파일 이름이 .png여도 됨), 한 장은 PNG */
/**
 * 그림(vw×vh 비율)을 w×h 캔버스에 **잘리지 않게** 넣는다 (2026-12-07 사용자: "몇 가지가 잘려" — 그 전엔 위젯 비율에 맞춰
 * 위아래를 잘라(slice) 날짜 글자·머리글이 위젯 밖으로 나갔다). 남는 띠는 그림 가장자리 한 줄을 늘려 채운다 —
 * 하늘·땅·물·바탕이 그대로 이어져 보인다.
 */
/**
 * 위젯 실제 비율을 정확히 몰라도 그림이 잘리지 않으면서 **가장 크게** 보이게 넣기 (2026-12-07 두 번째 손질).
 * 안드로이드 위젯 그림은 centerCrop이라, 실제 위젯 비율 a가 [lo, hi] 사이 어디든 이렇게 하면 된다:
 *  - 캔버스 비율을 hi(가장 넓은 경우)로 굽는다 → 실제 위젯에서는 높이가 꽉 차고 양옆만 잘린다.
 *  - 그림은 가로 h·lo 안(가장 좁은 위젯에서도 보이는 너비)에 높이를 꽉 채워(lo가 그림 비율 이상이면) 가운데에 넣는다.
 *  - 남는 양옆은 가장자리 색으로 이어 채운다.
 * 첫 손질(가로 1.6~2.7 칸 안에 넣기)은 캔버스를 알려 준 비율로 구워 그림이 위젯의 약 70%로 작아지고
 * 위아래 띠가 탁자·땅 색으로 늘어나 잘린 것처럼 보였다(사용자: "촛불 왜 더 잘려, 다른 것도 너무 작아").
 */
export function sceneBand(wide: boolean, px?: [number, number, number?]): [number, number] {
  const c = wide ? FW / SH : 1; // 그림 비율 (가로 448×190 — kit.tsx PAD)
  const est = px ? px[0] / px[1] : c;
  if (px?.[2] === 1) {
    // 새 APK가 런처에게서 받은 실제 크기 — 여유 5%만. 위젯이 그림보다 넓으면 높이를 꽉 채운다
    return [est >= c ? Math.max(c, est / 1.05) : est / 1.05, est * 1.05];
  }
  // 짐작한 크기: 갤럭시 탭에서 실제 위젯이 짐작보다 넓었다 → 넓은 쪽 여유를 크게
  return wide ? [Math.min(est, c), Math.max(est * 1.3, 2.8)] : [Math.min(est, 0.9), Math.max(est * 1.25, 1.25)];
}

async function toPng(svg: string, w: number, h: number, webp = false, vw = w, vh = h, band?: [number, number]): Promise<string> {
  const [amin, amax] = band ?? [w / h, w / h];
  const sw = Math.min(w, h * amin); // 가장 좁은 위젯에서도 보이는 너비
  const sh = Math.min(h, w / amax); // 가장 넓은 위젯에서도 보이는 높이
  const k = Math.min(sw / vw, sh / vh);
  const iw = Math.max(1, Math.round(vw * k));
  const ih = Math.max(1, Math.round(vh * k));
  const dx = Math.floor((w - iw) / 2);
  const dy = Math.floor((h - ih) / 2);
  const img = new Image();
  img.decoding = "async";
  await new Promise<void>((ok, fail) => {
    img.onload = () => ok();
    img.onerror = () => fail(new Error("scene image"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace("<svg ", `<svg width="${iw}" height="${ih}" `));
  });
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, dx, dy, iw, ih);
  // 남는 띠: 가장자리 몇 줄의 평균 한 줄을 늘려 채움 (한 줄만 쓰면 울타리 기둥 같은 게 걸려 띠가 통째로 그 색이 된다)
  const edge = (sx: number, sy: number, sw: number, sh: number, tx: number, ty: number, tw: number, th: number) => {
    if (tw <= 0 || th <= 0) return;
    const col = sw < sh; // 세로 띠(왼쪽·오른쪽)
    const tmp = document.createElement("canvas");
    tmp.width = col ? 1 : sw;
    tmp.height = col ? sh : 1;
    const t = tmp.getContext("2d")!;
    t.imageSmoothingQuality = "high";
    t.drawImage(canvas, sx, sy, sw, sh, 0, 0, tmp.width, tmp.height);
    ctx.drawImage(tmp, tx, ty, tw, th);
  };
  const S = Math.max(2, Math.round(8 * k)); // 그림 단위 약 8칸
  if (dx > 0) {
    edge(dx + 1, dy, S, ih, 0, dy, dx, ih);
    edge(dx + iw - 1 - S, dy, S, ih, dx + iw, dy, w - dx - iw, ih);
  }
  if (dy > 0) {
    edge(0, dy + 1, w, S, 0, 0, w, dy);
    edge(0, dy + ih - 1 - S, w, S, 0, dy + ih, w, h - dy - ih);
  }
  // toBlob은 압축을 화면 그리는 줄 밖에서 해서 toDataURL보다 덜 버벅인다 (2026-12-11)
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, webp ? "image/webp" : "image/png", 0.95));
  if (!blob) return canvas.toDataURL(webp ? "image/webp" : "image/png", 0.95).replace(/^data:image\/[\w+]+;base64,/, "");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** 한 장 굽고 쉬기 — 화면이 한가할 때까지 기다려 누르기·스크롤이 먼저 되게 (2026-12-11, 앱을 열 때 버벅임) */
const pause = () =>
  new Promise<void>((ok) =>
    setTimeout(() => {
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) ric(() => ok(), { timeout: 1500 });
      else ok();
    }, 60),
  );

/** 움직임 한 장의 화소 수 상한 — 런처가 모든 장을 한꺼번에 들고 있어서 (24장 × 42만 화소 × 4바이트 ≈ 40MB) */
const ANIM_MAX_PIXELS = 420_000;

/**
 * 그림 한 장(frames=1, 멈춘 그림) 또는 움직임 여러 장 → base64 배열 (움직임은 WebP, 한 장은 PNG).
 * px(위젯 실제 화소 크기)를 주면 그 비율·크기로(화소 수 상한까지 줄임) — 늘려 보이지 않아 선명하다. 없으면
 * 한 장 가로 900×428·정사각 500×500, 움직임 가로 576×274·정사각 336×336.
 * 한 장 굽고 쉬어 가며 화면이 버벅이지 않게 한다.
 * 시간대(색)는 data.hour로 정한다 — 늘 밤인 그림(오로라·스노우볼)은 밤.
 */
export async function renderSceneFrames(key: string, data: SceneData, frames = SCENE_FRAMES, px?: [number, number, number?]): Promise<string[]> {
  const scene = sceneByKey(key);
  if (!scene) return [];
  if (scene.still) frames = 1; // 통계 그림은 움직임이 없다 — 선명한 PNG 한 장
  const anim = frames > 1;
  // 크기를 모르면 갤럭시 탭 S9 FE+ 가로 홈 화면의 4×2(약 2.36:1)·2×2 비율로
  let [w, h] = scene.wide ? (anim ? [624, 264] : [1000, 424]) : anim ? [336, 336] : [500, 500];
  // 크기를 알려 주는 APK(_v 3 이상)면 캔버스를 가장 넓은 경우(hi) 비율로, 높이는 위젯 실제 높이로 — 위젯에서 높이가 꽉 찬다
  const band = px ? sceneBand(!!scene.wide, px) : undefined;
  if (px && band) {
    const ch = px[1];
    const cw = ch * band[1];
    const k = Math.min(1, Math.sqrt((anim ? ANIM_MAX_PIXELS : 1_000_000) / (cw * ch)));
    w = Math.max(160, Math.round(cw * k));
    h = Math.max(120, Math.round(ch * k));
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  const { resolve, done } = varResolver(scene.night ? "night" : phaseOf(data.hour));
  const out: string[] = [];
  try {
    for (let i = 0; i < frames; i++) {
      flushSync(() => root.render(createElement(scene.C, { d: data, t: anim ? i / frames : undefined })));
      const svg = resolve(host.innerHTML);
      out.push(await toPng(svg, w, h, anim, scene.wide ? FW : SQ, scene.wide ? SH : SQ, band));
      await pause();
    }
  } finally {
    root.unmount();
    done();
  }
  return out;
}

/** 예전 이름 — 멈춘 그림 한 장 */
export async function renderScenePng(key: string, data: SceneData): Promise<string> {
  return (await renderSceneFrames(key, data, 1))[0] ?? "";
}
