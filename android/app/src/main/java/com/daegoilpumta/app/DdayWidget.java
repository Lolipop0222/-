package com.daegoilpumta.app;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/** 디데이 위젯 — 가장 가까운 시험·디데이를 크게, 다음 두 개는 작게 */
public class DdayWidget extends WidgetKit.ArtWidget {
    @Override
    RemoteViews build(Context context, AppWidgetManager manager, int id, JSONObject d) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_dday);
        v.setOnClickPendingIntent(R.id.widget_root, WidgetKit.open(context, "/dday", 23));
        JSONArray list = d != null ? d.optJSONArray("ddays") : null;
        if (list == null || list.length() == 0) {
            v.setTextViewText(R.id.dd_big, "D-?");
            v.setTextViewText(R.id.dd_title, "디데이를 추가해 보세요");
            v.setTextViewText(R.id.dd_more, "");
            return v;
        }
        int shift = WidgetKit.daysSince(d); // 넘겨받은 날부터 하루씩 지났으면 그만큼 줄인다
        StringBuilder more = new StringBuilder();
        boolean first = true;
        for (int i = 0; i < list.length(); i++) {
            JSONObject x = list.optJSONObject(i);
            int days = x.optInt("days", 0) - shift;
            if (days < 0) continue;
            String label = days == 0 ? "D-DAY" : "D-" + days;
            if (first) {
                v.setTextViewText(R.id.dd_big, label);
                v.setTextViewText(R.id.dd_title, x.optString("title"));
                first = false;
            } else if (more.length() < 80) {
                if (more.length() > 0) more.append("\n");
                more.append(label).append("  ").append(x.optString("title"));
            }
        }
        if (first) {
            v.setTextViewText(R.id.dd_big, "D-?");
            v.setTextViewText(R.id.dd_title, "앱을 열면 새로 고쳐져요");
        }
        v.setTextViewText(R.id.dd_more, more.toString());
        return v;
    }
}
