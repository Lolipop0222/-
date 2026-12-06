"use client";

/**
 * 밤 풍경(components/scenes/*)을 PNG로 굽는다 → 안드로이드 위젯 그림 (2026-12-06).
 * 화면에 보이는 SVG와 똑같은 그림이 위젯에 들어간다. 위젯(RemoteViews)은 SVG·CSS 변수를 못 쓰므로:
 *  ① 화면 밖 React 루트에 그려 SVG 글자를 얻고 ② var(--nt-*) 등을 .night-scene의 실제 색으로 바꾸고
 *  ③ <img>로 읽어 canvas에 그린 뒤 PNG base64로.
 * 움직이는 위젯: t = 0, 1/32, … 31/32 로 32장(SCENE_FRAMES)을 구워 넘기면 위젯이 ViewFlipper로 150ms마다 넘긴다
 * (32 × 150ms = SCENE_LOOP_MS 4.8초 — 앱 안 움직임과 같은 빠르기. 2026-12-06 "너무 빨라 어지러워"로 16장·2.4초에서 늦춤).
 */

import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { SCENE_FRAMES } from "@/components/scenes/kit";
import { sceneByKey } from "@/components/scenes/registry";
import type { SceneData } from "@/lib/scenes";

function varResolver(): { resolve: (markup: string) => string; done: () => void } {
  const probe = document.createElement("div");
  probe.className = "night-scene";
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
async function toPng(svg: string, w: number, h: number, webp = false): Promise<string> {
  const img = new Image();
  img.decoding = "async";
  await new Promise<void>((ok, fail) => {
    img.onload = () => ok();
    img.onerror = () => fail(new Error("scene image"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL(webp ? "image/webp" : "image/png", 0.88).replace(/^data:image\/[\w+]+;base64,/, "");
}

const pause = () => new Promise<void>((ok) => setTimeout(ok, 16));

/**
 * 그림 한 장(frames=1, 멈춘 그림) 또는 움직임 32장 → PNG base64 배열.
 * 크기: 한 장이면 가로 900×428·정사각 500×500, 움직임이면 가로 576×274·정사각 336×336 (32장을 런처가 한꺼번에 들고 있어서 — 메모리 때문에 작게).
 * 한 장 굽고 쉬어 가며 화면이 버벅이지 않게 한다.
 */
export async function renderSceneFrames(key: string, data: SceneData, frames = SCENE_FRAMES): Promise<string[]> {
  const scene = sceneByKey(key);
  if (!scene) return [];
  const anim = frames > 1;
  const [w, h] = scene.wide ? (anim ? [576, 274] : [900, 428]) : anim ? [336, 336] : [500, 500];
  const host = document.createElement("div");
  const root = createRoot(host);
  const { resolve, done } = varResolver();
  const out: string[] = [];
  try {
    for (let i = 0; i < frames; i++) {
      flushSync(() => root.render(createElement(scene.C, { d: data, t: anim ? i / frames : undefined })));
      const svg = resolve(host.innerHTML).replace("<svg ", `<svg width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" `);
      out.push(await toPng(svg, w, h, anim));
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
