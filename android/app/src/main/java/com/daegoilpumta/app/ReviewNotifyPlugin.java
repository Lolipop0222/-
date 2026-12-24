package com.daegoilpumta.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 웹 → 복습 알림 (2026-12-10). Capacitor.Plugins.ReviewNotify
 *   schedule({events:[{at, id, title, text, path}]}) — 앞으로 보낼 알림 (빈 배열 = 모두 끄기)
 *   status() → {enabled, asked, v, next, count, exact}  /  request() — Android 13+ 알림 권한 묻기 (그 전에는 설정 화면만)
 *   test() — 지금 바로 시험 알림 (v 2, 2026-12-21 — 사용자: "복습 알림이 안 와")
 * 웹 쪽은 components/ReviewNotifySync.tsx · components/workbooks/ReviewNotifyStatus.tsx.
 */
@CapacitorPlugin(name = "ReviewNotify")
public class ReviewNotifyPlugin extends Plugin {

    @PluginMethod
    public void schedule(PluginCall call) {
        JSArray ev = call.getArray("events");
        if (ev == null) ev = new JSArray();
        ReviewNotify.channel(getContext());
        ReviewNotify.save(getContext(), ev);
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject out = new JSObject();
        out.put("enabled", ReviewNotify.enabled(getContext()));
        out.put("asked", ReviewNotify.prefs(getContext()).getBoolean("asked", false));
        out.put("v", 2);
        out.put("next", ReviewNotify.prefs(getContext()).getLong("next", 0));
        out.put("count", ReviewNotify.events(getContext()).length());
        out.put("exact", ReviewNotify.exact(getContext()));
        call.resolve(out);
    }

    @PluginMethod
    public void test(PluginCall call) {
        boolean ok = ReviewNotify.enabled(getContext());
        if (ok) ReviewNotify.show(getContext(), 9990, "대품타 알림 시험", "이 알림이 보이면 복습 알림도 정한 시각에 와요.", "/review/settings");
        JSObject out = new JSObject();
        out.put("shown", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void request(PluginCall call) {
        ReviewNotify.channel(getContext());
        if (Build.VERSION.SDK_INT >= 33
            && getActivity() != null
            && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ReviewNotify.prefs(getContext()).edit().putBoolean("asked", true).apply();
            ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 8801);
        }
        JSObject out = new JSObject();
        out.put("enabled", ReviewNotify.enabled(getContext()));
        call.resolve(out);
    }
}
