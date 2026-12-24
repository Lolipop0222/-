"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import type { SceneData } from "@/lib/scenes";
import { SCENE_LOOP_MS } from "@/components/scenes/kit";

/**
 * 밤 풍경을 움직이게 그린다 — 화면에 보일 때만 초당 약 24번 t를 흘려 보낸다(안 보이면 멈춤, 배터리 아낌).
 * 움직임 줄이기 설정이면 t 없이 멈춘 그림.
 */
export default function AnimatedScene({ C, d }: { C: ComponentType<{ d: SceneData; t?: number }>; d: SceneData }) {
  const box = useRef<HTMLDivElement>(null);
  const [t, setT] = useState<number | undefined>(undefined);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let last = 0;
    let visible = false;
    const loop = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      if (now - last >= 40) {
        last = now;
        setT((now % SCENE_LOOP_MS) / SCENE_LOOP_MS);
      }
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      start();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", start);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", start);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div ref={box}>
      <C d={d} t={t} />
    </div>
  );
}
