package com.daegoilpumta.app;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/** 공부 잔디 위젯 — 최근 16주 날마다 공부한 양 + 연속 공부 일수 (그림: WidgetArt.grass) */
public class GrassWidget extends WidgetKit.ArtWidget {
    @Override
    RemoteViews build(Context context, AppWidgetManager manager, int id, JSONObject d) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_grass);
        v.setOnClickPendingIntent(R.id.widget_root, WidgetKit.open(context, "/stats", 22));
        JSONObject heat = d != null ? d.optJSONObject("heat") : null;
        JSONArray secs = heat != null ? heat.optJSONArray("secs") : null;
        int streak = d != null ? d.optInt("streak", 0) : 0;
        int shift = WidgetKit.daysSince(d);
        if (secs != null && shift > 0) {
            // 앱을 안 연 날만큼 빈 칸을 붙이고 앞을 자른다 (마지막 칸 = 오늘)
            JSONArray moved = new JSONArray();
            int n = secs.length();
            int keepFrom = Math.min(n, shift + ((7 - (shift % 7)) % 7)); // 월요일 줄 맞춤 유지
            for (int i = keepFrom; i < n; i++) moved.put(secs.optLong(i, 0));
            for (int i = 0; i < shift; i++) moved.put(0);
            secs = moved;
            if (shift > 1) streak = 0;
        }
        int active = 0;
        if (secs != null) for (int i = 0; i < secs.length(); i++) if (secs.optLong(i, 0) > 0) active++;
        v.setTextViewText(R.id.grass_streak, streak > 0 ? "🔥 " + streak + "일 연속" : "");
        v.setTextViewText(R.id.grass_sub, secs != null ? "최근 16주 중 " + active + "일 공부" : "대품타를 열면 잔디가 자라요");
        int[] s = WidgetKit.sizePx(context, manager, id, 280, 150);
        float u = s[2] / 100f;
        v.setImageViewBitmap(R.id.grass_img, WidgetArt.grass(secs, s[0] - Math.round(28 * u), Math.max(50, s[1] - Math.round(54 * u)), u));
        return v;
    }
}
