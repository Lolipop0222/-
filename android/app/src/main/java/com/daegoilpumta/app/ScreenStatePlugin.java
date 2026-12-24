package com.daegoilpumta.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.PowerManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 화면 꺼짐과 다른 앱으로 간 것 가리기 (2026-12-11, 사용자: "화면을 꺼도 시간이 흐르게, 다른 앱을 켜면 꺼지고").
 * 웹에서는 둘 다 visibilitychange(hidden)라 구분이 안 된다 → 앱이 멈출 때(onPause) 화면이 켜져 있었는지와
 * 화면 꺼짐·켜짐·잠금 해제 시각을 기억해 두고, 웹(components/StudyProvider.tsx)이 앱으로 돌아올 때 away()로 묻는다.
 *   away() → {v, pausedAt, interactive(멈출 때 화면 켜짐), offAt, onAt, presentAt} — 시각은 모두 System.currentTimeMillis()
 */
@CapacitorPlugin(name = "ScreenState")
public class ScreenStatePlugin extends Plugin {

    private long pausedAt = 0;
    private boolean pausedInteractive = true;
    private long offAt = 0;
    private long onAt = 0;
    private long presentAt = 0;
    private BroadcastReceiver receiver;

    @Override
    public void load() {
        receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                String a = i.getAction();
                long t = System.currentTimeMillis();
                if (Intent.ACTION_SCREEN_OFF.equals(a)) offAt = t;
                else if (Intent.ACTION_SCREEN_ON.equals(a)) onAt = t;
                else if (Intent.ACTION_USER_PRESENT.equals(a)) presentAt = t;
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_SCREEN_OFF);
        f.addAction(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_USER_PRESENT);
        Context ctx = getContext().getApplicationContext();
        // 시스템이 보내는 방송이라 내보내지 않음(NOT_EXPORTED)으로도 받는다
        if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(receiver, f, Context.RECEIVER_NOT_EXPORTED);
        else ctx.registerReceiver(receiver, f);
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        pausedAt = System.currentTimeMillis();
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        // 전원 단추·화면 꺼짐 시간으로 꺼질 때는 이미 화면이 꺼진(대화형 아님) 상태로 멈춘다
        pausedInteractive = pm == null || pm.isInteractive();
    }

    @Override
    protected void handleOnDestroy() {
        if (receiver != null) {
            try {
                getContext().getApplicationContext().unregisterReceiver(receiver);
            } catch (Exception ignored) {
                // 이미 풀렸으면 그만
            }
            receiver = null;
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void away(PluginCall call) {
        JSObject out = new JSObject();
        out.put("v", 1);
        out.put("pausedAt", pausedAt);
        out.put("interactive", pausedInteractive);
        out.put("offAt", offAt);
        out.put("onAt", onAt);
        out.put("presentAt", presentAt);
        call.resolve(out);
    }
}
