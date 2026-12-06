package com.daegoilpumta.app;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.net.Uri;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/** 빠른 시작 위젯 — 과목을 누르면 앱이 열리면서 그 과목 타이머가 바로 시작된다 (/timer?start=과목). 공부 중이면 흐르는 시계 */
public class QuickWidget extends WidgetKit.ArtWidget {
    private static final int[] BTN = { R.id.q_kor, R.id.q_eng, R.id.q_math, R.id.q_soc, R.id.q_sci, R.id.q_his };

    @Override
    RemoteViews build(Context context, AppWidgetManager manager, int id, JSONObject d) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_quick);
        for (int i = 0; i < BTN.length; i++) {
            v.setOnClickPendingIntent(BTN[i], WidgetKit.open(context, "/timer?start=" + Uri.encode(WidgetKit.SUBJECTS[i]), 30 + i));
        }
        v.setOnClickPendingIntent(R.id.q_manual, WidgetKit.open(context, "/timer/manual", 40));
        v.setOnClickPendingIntent(R.id.q_planner, WidgetKit.open(context, "/planner", 41));
        JSONObject run = d != null ? d.optJSONObject("running") : null;
        long now = System.currentTimeMillis();
        long startedAt = run != null ? run.optLong("startedAt", 0) : 0;
        if (run != null && startedAt > 0 && now >= startedAt && now - startedAt < 4L * 3600_000L) {
            v.setViewVisibility(R.id.q_running, View.VISIBLE);
            v.setTextViewText(R.id.q_label, run.optString("subject", "공부") + " 공부 중");
            v.setChronometer(R.id.q_chrono, SystemClock.elapsedRealtime() - (now - startedAt), null, true);
            v.setOnClickPendingIntent(R.id.q_running, WidgetKit.open(context, "/timer", 42));
        } else {
            v.setViewVisibility(R.id.q_running, View.GONE);
            v.setChronometer(R.id.q_chrono, SystemClock.elapsedRealtime(), null, false);
        }
        return v;
    }
}
