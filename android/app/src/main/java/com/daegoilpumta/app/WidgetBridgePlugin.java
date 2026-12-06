package com.daegoilpumta.app;

import android.content.Context;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 웹(대품타 화면) → 홈 화면 위젯으로 오늘 공부 정보를 넘기는 다리 (2026-12-06, 갤럭시 탭 위젯).
 * 웹이 Capacitor.Plugins.WidgetBridge.update({...})를 부르면 SharedPreferences에 저장하고 위젯을 다시 그린다.
 * 웹 쪽은 components/WidgetSync.tsx · lib/widget.ts.
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        JSObject data = call.getData();
        Context ctx = getContext();
        ctx.getSharedPreferences(StudyWidget.PREFS, Context.MODE_PRIVATE).edit().putString(StudyWidget.KEY, data.toString()).apply();
        WidgetKit.updateAll(ctx); // 모든 종류의 위젯
        call.resolve();
    }
}
