package com.daegoilpumta.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 웹(대품타 화면) → 홈 화면 위젯으로 오늘 공부 정보를 넘기는 다리 (2026-12-06, 갤럭시 탭 위젯).
 * 웹이 Capacitor.Plugins.WidgetBridge.update({...})를 부르면 SharedPreferences에 저장하고 위젯을 다시 그린다.
 * 밤 풍경 위젯: installed()로 놓인 종류를 알려 주고, scenes({images:{city: base64 PNG, …}})로 그림을 받는다.
 * 웹 쪽은 components/WidgetSync.tsx · lib/widget.ts · lib/sceneRaster.ts.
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

    /** 홈 화면에 놓인 밤 풍경 위젯 수 { city: 1, moon: 0, … } — 놓인 것만 웹이 그림을 굽는다 */
    @PluginMethod
    public void installed(PluginCall call) {
        Context ctx = getContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        JSObject out = new JSObject();
        for (SceneWidget w : SceneWidget.all()) {
            out.put(w.key(), manager.getAppWidgetIds(new ComponentName(ctx, w.getClass())).length);
        }
        call.resolve(out);
    }

    @PluginMethod
    public void scenes(PluginCall call) {
        Context ctx = getContext();
        JSObject images = call.getObject("images");
        if (images == null) {
            call.reject("no images");
            return;
        }
        try {
            for (SceneWidget w : SceneWidget.all()) {
                String b64 = images.getString(w.key());
                if (b64 != null && !b64.isEmpty()) SceneWidget.save(ctx, w.key(), Base64.decode(b64, Base64.DEFAULT));
            }
        } catch (Exception e) {
            call.reject("save failed");
            return;
        }
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        for (SceneWidget w : SceneWidget.all()) {
            for (int id : manager.getAppWidgetIds(new ComponentName(ctx, w.getClass()))) w.render(ctx, manager, id);
        }
        call.resolve();
    }
}
