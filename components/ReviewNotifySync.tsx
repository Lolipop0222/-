"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { buildEvents, notifyPlugin, sendEvents } from "@/lib/reviewNotify";
import { useReview } from "@/lib/useReview";

/** layout — APK이고 로그인했으면 복습 알림 목록을 계산해 네이티브에 넘긴다 (lib/reviewNotify.ts) */
export default function ReviewNotifySync() {
  const auth = useAuth();
  const [native, setNative] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setNative(!!notifyPlugin()), 0);
    return () => clearTimeout(id);
  }, []);
  if (!native || auth.status !== "ready") return null;
  return <Inner />;
}

function Inner() {
  const { data, missing } = useReview();
  useEffect(() => {
    if (missing) return;
    if (!data) return;
    sendEvents(buildEvents(data, Date.now()));
  }, [data, missing]);
  return null;
}
