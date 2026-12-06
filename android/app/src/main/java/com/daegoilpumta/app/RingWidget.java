package com.daegoilpumta.app;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/** 오늘 링 위젯 — 과목별 조각 링 + 최근 14일 평균 대비 바깥 줄 + 공부 중이면 흐르는 시계 (그림: WidgetArt.ring) */
public class RingWidget extends WidgetKit.ArtWidget {
    @Override
    RemoteViews build(Context context, AppWidgetManager manager, int id, JSONObject d) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_ring);
        v.setOnClickPendingIntent(R.id.widget_root, WidgetKit.open(context, "/timer", 21));
        boolean fresh = WidgetKit.fresh(d);
        long[] by = WidgetArt.subjects(fresh ? d.optJSONObject("bySubject") : null);
        long total = fresh ? d.optLong("todaySec", 0) : 0;
        long avg = d != null ? d.optLong("avg14", 0) : 0;
        int[] s = WidgetKit.sizePx(context, manager, id, 150, 150);
        float u = s[2] / 100f;
        int size = Math.max(80, Math.min(s[0], s[1]) - Math.round(30 * u));
        v.setImageViewBitmap(R.id.ring_img, WidgetArt.ring(by, total, avg, size, u));
        JSONObject run = d != null ? d.optJSONObject("running") : null;
        long now = System.currentTimeMillis();
        long startedAt = run != null ? run.optLong("startedAt", 0) : 0;
        if (run != null && startedAt > 0 && now >= startedAt && now - startedAt < 4L * 3600_000L) {
            v.setViewVisibility(R.id.ring_running, View.VISIBLE);
            v.setTextViewText(R.id.ring_label, run.optString("subject", "공부"));
            v.setChronometer(R.id.ring_chrono, SystemClock.elapsedRealtime() - (now - startedAt), null, true);
        } else {
            v.setViewVisibility(R.id.ring_running, View.GONE);
            v.setChronometer(R.id.ring_chrono, SystemClock.elapsedRealtime(), null, false);
        }
        return v;
    }
}
