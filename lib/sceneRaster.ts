"use client";

/**
 * 밤 풍경(components/scenes/Scenes.tsx)을 PNG로 굽는다 → 안드로이드 위젯 그림 (2026-12-06).
 * 화면에 보이는 SVG와 똑같은 그림이 위젯에 들어간다. 위젯(RemoteViews)은 SVG·CSS 변수를 못 쓰므로:
 *  ① 화면 밖 React 루트에 그려 SVG 글자를 얻고 ② var(--nt-*) 등을 .night-scene의 실제 색으로 바꾸고
 *  ③ <img>로 읽어 canvas에 그린 뒤 PNG base64로.
 */

import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { SCENES, type SceneKey } from "@/components/scenes/Scenes";
import type { SceneData } from "@/lib/scenes";

function svgMarkup(key: SceneKey, data: SceneData): string {
  const scene = SCENES.find((s) => s.key === key)!;
  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() => root.render(createElement(scene.C, { d: data })));
  const html = host.innerHTML;
  root.unmount();
  return html;
}

function resolveVars(markup: string): string {
  const probe = document.createElement("div");
  probe.className = "night-scene";
  probe.style.display = "none";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const out = markup.replace(/var\(--([\w-]+)\)/g, (_, name: string) => cs.getPropertyValue(`--${name}`).trim() || "#000");
  probe.remove();
  return out;
}

/** 그림 하나 → PNG base64 (data: 앞부분 없이). 가로 그림 900×428, 달 500×500 */
export async function renderScenePng(key: SceneKey, data: SceneData): Promise<string> {
  const wide = SCENES.find((s) => s.key === key)!.wide;
  const [w, h] = wide ? [900, 428] : [500, 500];
  const svg = resolveVars(svgMarkup(key, data)).replace("<svg ", `<svg width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" `);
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
  return canvas.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
}
