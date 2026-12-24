package com.daegoilpumta.app;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/** 이번 주 그래프 위젯 — 최근 7일 과목별 누적 막대 + 평균 점선 (그림: WidgetArt.week) */
public class WeekWidget extends WidgetKit.ArtWidget {
    @Override
    RemoteViews build(Context context, AppWidgetManager manager, int id, JSONObject d) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_week);
        v.setOnClickPendingIntent(R.id.widget_root, WidgetKit.open(context, "/stats", 20));
        JSONArray days = d != null ? d.optJSONArray("days7") : null;
        boolean fresh = WidgetKit.fresh(d);
        if (days == null || days.length() == 0) {
            v.setTextViewText(R.id.week_total, "-");
            v.setTextViewText(R.id.week_sub, "대품타를 열면 그래프가 생겨요");
            v.setViewVisibility(R.id.week_chart, View.GONE);
            return v;
        }
        long sum = 0;
        for (int i = 0; i < days.length(); i++) sum += days.optJSONObject(i).optLong("total", 0);
        v.setTextViewText(R.id.week_total, WidgetKit.hm(sum));
        v.setTextViewText(R.id.week_sub, "최근 7일 · 하루 평균 " + WidgetKit.hm(sum / days.length()) + (fresh ? "" : " · 앱을 열면 새로 고쳐져요"));
        int[] s = WidgetKit.sizePx(context, manager, id, 280, 150);
        float u = s[2] / 100f;
        int chartH = Math.max(60, s[1] - Math.round(56 * u));
        v.setViewVisibility(R.id.week_chart, View.VISIBLE);
        v.setImageViewBitmap(R.id.week_chart, WidgetArt.week(days, s[0] - Math.round(28 * u), chartH, u));
        return v;
    }
}
