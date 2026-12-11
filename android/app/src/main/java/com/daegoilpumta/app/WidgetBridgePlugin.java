package com.daegoilpumta.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import org.json.JSONArray;

/**
 * 웹(대품타 화면) → 홈 화면 위젯으로 오늘 공부 정보를 넘기는 다리 (2026-12-06, 갤럭시 탭 위젯).
 * 웹이 Capacitor.Plugins.WidgetBridge.update({...})를 부르면 SharedPreferences에 저장하고 위젯을 다시 그린다.
 * 밤 풍경 위젯: installed()로 놓인 위젯들이 보여 줄 그림 key를 알려 주고("_v": 2 = 움직임·그림 고르기를 아는 APK),
 *   scenes({frames:{city:[base64 WebP × 24]}}) 또는 예전 방식 scenes({images:{city: base64}})로 그림을 받고,
 *   catalog({items:[{key,title,wide,candidate,path}]})로 위젯 설정 화면에 보일 그림 목록을 받는다.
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

    /**
     * 놓인 밤 풍경 위젯들이 보여 줄 그림 { city: 1, train: 2, …, _v: 3, _px: { city: [가로px, 세로px] } } — 놓인 것만 웹이 그림을 굽는다.
     * _v 3 = 24장을 200ms마다 넘기는 APK, _px = 그 그림을 띄운 위젯 중 가장 큰 실제 화소 크기 — 웹이 이 크기에 맞춰 선명하게 굽는다.
     * _v 4 (2026-12-07) = _px가 지금 화면 방향의 크기이고 세 번째 값 1이면 런처가 알려 준 정확한 크기(WidgetKit.realDp), _dbg = 사람이 읽는 크기 글자.
     */
    @PluginMethod
    public void installed(PluginCall call) {
        Context ctx = getContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        JSObject out = new JSObject();
        JSObject px = new JSObject();
        JSObject dbg = new JSObject();
        float dens = ctx.getResources().getDisplayMetrics().density;
        for (SceneWidget w : SceneWidget.all()) {
            for (int id : manager.getAppWidgetIds(new ComponentName(ctx, w.getClass()))) {
                String k = w.sceneFor(ctx, id);
                out.put(k, out.optInt(k, 0) + 1);
                float[] r = WidgetKit.realDp(ctx, manager.getAppWidgetOptions(id));
                if (r != null) {
                    int pw = Math.round(r[0] * dens);
                    int ph = Math.round(r[1] * dens);
                    org.json.JSONArray prev = px.optJSONArray(k);
                    if (prev == null || prev.optInt(0) * prev.optInt(1) < pw * ph) {
                        JSArray a = new JSArray();
                        a.put(pw);
                        a.put(ph);
                        a.put(r[2] > 0 ? 1 : 0); // 1 = 런처가 알려 준 실제 크기(Android 12+), 0 = 짐작
                        px.put(k, a);
                        dbg.put(k, Math.round(r[0]) + "×" + Math.round(r[1]) + "dp" + (r[2] > 0 ? "" : " (짐작)"));
                    }
                }
            }
        }
        // 5 (2026-12-07) = 풍경을 시간대 네 벌(<key>--night 등)로 받아 지금 시각에 맞는 것을 보여 줌
        // 6 (2026-12-11) = 디데이 그림을 날짜별(<key>--d20261211)로 받아 오늘 것을 보여 줌
        out.put("_v", 6);
        out.put("_px", px);
        out.put("_dbg", dbg);
        call.resolve(out);
    }

    @PluginMethod
    public void catalog(PluginCall call) {
        JSArray items = call.getArray("items");
        if (items == null) {
            call.reject("no items");
            return;
        }
        SceneWidget.prefs(getContext()).edit().putString("catalog", items.toString()).apply();
        call.resolve();
    }

    @PluginMethod
    public void scenes(PluginCall call) {
        Context ctx = getContext();
        JSObject frames = call.getObject("frames");
        JSObject images = call.getObject("images");
        if (frames == null && images == null) {
            call.reject("no images");
            return;
        }
        List<String> changed = new ArrayList<>();
        try {
            if (frames != null) {
                Iterator<String> keys = frames.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    JSONArray a = frames.getJSONArray(k);
                    List<byte[]> pngs = new ArrayList<>();
                    for (int i = 0; i < a.length() && i < 32; i++) pngs.add(Base64.decode(a.getString(i), Base64.DEFAULT));
                    SceneWidget.saveFrames(ctx, k, pngs);
                    changed.add(k.split("--")[0]); // city--day → city
                }
            }
            if (images != null) {
                Iterator<String> keys = images.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    List<byte[]> one = new ArrayList<>();
                    one.add(Base64.decode(images.getString(k), Base64.DEFAULT));
                    SceneWidget.saveFrames(ctx, k, one);
                    changed.add(k.split("--")[0]);
                }
            }
        } catch (Exception e) {
            call.reject("save failed");
            return;
        }
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        for (SceneWidget w : SceneWidget.all()) {
            for (int id : manager.getAppWidgetIds(new ComponentName(ctx, w.getClass()))) {
                if (changed.contains(w.sceneFor(ctx, id))) w.render(ctx, manager, id);
            }
        }
        call.resolve();
    }
}
