package com.daegoilpumta.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.os.Bundle;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 밤 풍경 위젯 설정 — 이 위젯에 어떤 그림을 띄울지 고른다 (2026-12-06, 사용자: "위젯은 내가 설정한 통계가 보이도록").
 * 위젯을 놓을 때(Android 11 이하) 또는 위젯을 길게 눌러 「설정」(Android 12+, reconfigurable)으로 열린다.
 * 목록은 웹이 넘긴 catalog (정식 + 후보), 위젯 모양(가로 4×2 / 정사각 2×2)에 맞는 것만.
 * 아직 구운 그림이 없는 그림을 고르면 앱을 열어 굽게 한다(WidgetSync가 앱으로 돌아올 때 굽는다).
 */
public class SceneConfigActivity extends Activity {

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Bundle extras = getIntent().getExtras();
        final int id = extras == null ? AppWidgetManager.INVALID_APPWIDGET_ID : extras.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        final Intent result = new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        // 그냥 닫아도 위젯은 기본 그림으로 남게
        setResult(RESULT_OK, result);
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        final AppWidgetManager manager = AppWidgetManager.getInstance(this);
        AppWidgetProviderInfo info = manager.getAppWidgetInfo(id);
        final SceneWidget widget = widgetFor(info == null ? "" : info.provider.getClassName());
        if (widget == null) {
            finish();
            return;
        }
        String current = widget.sceneFor(this, id);
        JSONArray cat = SceneWidget.catalog(this);
        final List<String> keys = new ArrayList<>();
        List<String> labels = new ArrayList<>();
        for (int i = 0; i < cat.length(); i++) {
            JSONObject o = cat.optJSONObject(i);
            if (o == null || o.optBoolean("wide", true) != widget.wide()) continue;
            String k = o.optString("key");
            keys.add(k);
            labels.add((k.equals(current) ? "✓ " : "    ") + o.optString("title", k) + (o.optBoolean("candidate") ? "  · 후보" : ""));
        }
        if (keys.isEmpty()) {
            finish();
            return;
        }
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle("위젯에 띄울 밤 풍경")
            .setItems(labels.toArray(new String[0]), (dlg, which) -> {
                String k = keys.get(which);
                SceneWidget.choose(this, id, k);
                widget.render(this, manager, id);
                if (!SceneWidget.has(this, k)) {
                    // 그림이 아직 없으면 앱을 열어 굽게 한다
                    Toast.makeText(this, "앱에서 그림을 그리고 있어요", Toast.LENGTH_SHORT).show();
                    startActivity(new Intent(this, MainActivity.class).putExtra("widget_path", MainActivity.RESUME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                }
                finish();
            })
            .setOnCancelListener((dlg) -> finish())
            .show();
    }

    static SceneWidget widgetFor(String className) {
        for (SceneWidget w : SceneWidget.all()) if (w.getClass().getName().equals(className)) return w;
        return null;
    }
}
