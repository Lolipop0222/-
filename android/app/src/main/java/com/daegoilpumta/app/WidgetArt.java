package com.daegoilpumta.app;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.DashPathEffect;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 위젯 그래프 그림 (2026-12-06, 사용자: "위젯에 공부 데이터 시각화한 걸 띄워 줘").
 * RemoteViews는 그림을 직접 못 그려서 Canvas로 비트맵을 만들어 ImageView에 넣는다. 색은 앱 기본 다크 테마.
 */
public final class WidgetArt {

    private WidgetArt() {}

    private static Paint paint(int color) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(color);
        return p;
    }

    private static Paint text(int color, float size, boolean bold, Paint.Align align) {
        Paint p = paint(color);
        p.setTextSize(size);
        p.setTextAlign(align);
        if (bold) p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        return p;
    }

    private static long[] bySubject(JSONArray arr) {
        long[] out = new long[WidgetKit.SUBJECTS.length];
        if (arr == null) return out;
        for (int i = 0; i < out.length && i < arr.length(); i++) out[i] = arr.optLong(i, 0);
        return out;
    }

    /** 이번 주(최근 7일) 과목별 누적 막대 + 평균 점선. days = [{label, by:[6], total}] */
    public static Bitmap week(JSONArray days, int w, int h, float u) {
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        int n = days != null ? days.length() : 0;
        if (n == 0) return bmp;
        float labelH = 16 * u;
        float top = 16 * u;
        float bottom = h - labelH;
        long max = 3600;
        long sum = 0;
        for (int i = 0; i < n; i++) {
            long t = days.optJSONObject(i).optLong("total", 0);
            max = Math.max(max, t);
            sum += t;
        }
        float slot = (float) w / n;
        float bw = Math.min(slot * 0.56f, 34 * u);
        Paint lab = text(WidgetKit.FAINT, 10 * u, false, Paint.Align.CENTER);
        Paint labToday = text(WidgetKit.TEXT, 10 * u, true, Paint.Align.CENTER);
        Paint val = text(WidgetKit.MUTED, 9 * u, true, Paint.Align.CENTER);
        Paint base = paint(WidgetKit.LINE);
        c.drawRect(0, bottom, w, bottom + Math.max(1, u), base);
        for (int i = 0; i < n; i++) {
            JSONObject d = days.optJSONObject(i);
            long[] by = bySubject(d.optJSONArray("by"));
            float x = slot * i + (slot - bw) / 2;
            float y = bottom;
            boolean today = i == n - 1;
            // 빈 칸 자리 (그날 안 했으면 옅은 기둥)
            Paint ghost = paint(WidgetKit.SURFACE2);
            ghost.setAlpha(110);
            c.drawRoundRect(new RectF(x, top, x + bw, bottom), 5 * u, 5 * u, ghost);
            for (int k = 0; k < by.length; k++) {
                if (by[k] <= 0) continue;
                float hh = (bottom - top) * by[k] / max;
                Paint p = paint(WidgetKit.COLORS[k]);
                if (!today) p.setAlpha(205);
                c.drawRoundRect(new RectF(x, y - hh, x + bw, y), 4 * u, 4 * u, p);
                y -= hh;
            }
            long total = d.optLong("total", 0);
            if (total > 0) c.drawText(WidgetKit.shortH(total), x + bw / 2, y - 4 * u, val);
            c.drawText(d.optString("label"), x + bw / 2, h - 3 * u, today ? labToday : lab);
        }
        if (sum > 0) {
            float avgY = bottom - (bottom - top) * (sum / (float) n) / max;
            Paint dash = paint(WidgetKit.ACCENT);
            dash.setStyle(Paint.Style.STROKE);
            dash.setStrokeWidth(1.4f * u);
            dash.setPathEffect(new DashPathEffect(new float[] { 5 * u, 4 * u }, 0));
            c.drawLine(0, avgY, w, avgY, dash);
        }
        return bmp;
    }

    /** 오늘 링: 안쪽 = 과목별 조각, 바깥 가는 줄 = 최근 평균 대비, 가운데 = 오늘 합계 */
    public static Bitmap ring(long[] by, long total, long avg, int size, float u) {
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        float cx = size / 2f;
        float stroke = size * 0.11f;
        float r = size / 2f - stroke * 1.25f;
        RectF box = new RectF(cx - r, cx - r, cx + r, cx + r);
        Paint track = paint(WidgetKit.SURFACE2);
        track.setStyle(Paint.Style.STROKE);
        track.setStrokeWidth(stroke);
        c.drawArc(box, 0, 360, false, track);
        if (total > 0) {
            float start = -90;
            for (int k = 0; k < by.length; k++) {
                if (by[k] <= 0) continue;
                float sweep = 360f * by[k] / total;
                Paint p = paint(WidgetKit.COLORS[k]);
                p.setStyle(Paint.Style.STROKE);
                p.setStrokeWidth(stroke);
                c.drawArc(box, start + 1.2f, Math.max(0.5f, sweep - 2.4f), false, p);
                start += sweep;
            }
        }
        // 바깥: 평균 대비
        float r2 = size / 2f - stroke * 0.35f;
        RectF box2 = new RectF(cx - r2, cx - r2, cx + r2, cx + r2);
        Paint thin = paint(WidgetKit.LINE);
        thin.setStyle(Paint.Style.STROKE);
        thin.setStrokeWidth(stroke * 0.22f);
        thin.setStrokeCap(Paint.Cap.ROUND);
        c.drawArc(box2, 0, 360, false, thin);
        if (avg > 0 && total > 0) {
            Paint acc = paint(total >= avg ? WidgetKit.LIVE : WidgetKit.ACCENT);
            acc.setStyle(Paint.Style.STROKE);
            acc.setStrokeWidth(stroke * 0.22f);
            acc.setStrokeCap(Paint.Cap.ROUND);
            c.drawArc(box2, -90, Math.min(360f, 360f * total / avg), false, acc);
        }
        Paint big = text(WidgetKit.TEXT, size * 0.15f, true, Paint.Align.CENTER);
        Paint small = text(WidgetKit.MUTED, size * 0.075f, false, Paint.Align.CENTER);
        String main = total >= 3600 ? (total / 3600) + ":" + String.format(java.util.Locale.US, "%02d", (total % 3600) / 60) : (total / 60) + "분";
        c.drawText(main, cx, cx + size * 0.05f, big);
        c.drawText(avg > 0 ? "평균의 " + Math.round(100.0 * total / avg) + "%" : "오늘", cx, cx + size * 0.15f, small);
        return bmp;
    }

    /** 공부 잔디: secs = 날짜별 초(월요일부터, 마지막이 오늘), 7줄 × 주 칸 */
    public static Bitmap grass(JSONArray secs, int w, int h, float u) {
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        int n = secs != null ? secs.length() : 0;
        if (n == 0) return bmp;
        int weeks = (n + 6) / 7;
        float gap = 3 * u;
        float cell = Math.min((w - gap * (weeks - 1)) / weeks, (h - gap * 6) / 7f);
        float offX = (w - (cell * weeks + gap * (weeks - 1))) / 2;
        float offY = (h - (cell * 7 + gap * 6)) / 2;
        // 4단계 진하기: 공부한 날을 4등분
        long[] v = new long[n];
        int cnt = 0;
        for (int i = 0; i < n; i++) {
            v[i] = secs.optLong(i, 0);
            if (v[i] > 0) cnt++;
        }
        long[] sorted = new long[cnt];
        int j = 0;
        for (long x : v) if (x > 0) sorted[j++] = x;
        java.util.Arrays.sort(sorted);
        long q1 = cnt > 0 ? sorted[cnt / 4] : 1;
        long q2 = cnt > 0 ? sorted[cnt / 2] : 1;
        long q3 = cnt > 0 ? sorted[Math.min(cnt - 1, cnt * 3 / 4)] : 1;
        for (int i = 0; i < n; i++) {
            int col = i / 7;
            int row = i % 7;
            float x = offX + col * (cell + gap);
            float y = offY + row * (cell + gap);
            Paint p;
            if (v[i] <= 0) p = paint(WidgetKit.SURFACE2);
            else {
                p = paint(WidgetKit.ACCENT);
                p.setAlpha(v[i] >= q3 ? 255 : v[i] >= q2 ? 190 : v[i] >= q1 ? 130 : 80);
            }
            RectF r = new RectF(x, y, x + cell, y + cell);
            c.drawRoundRect(r, cell * 0.25f, cell * 0.25f, p);
            if (i == n - 1) {
                Paint o = paint(WidgetKit.TEXT);
                o.setStyle(Paint.Style.STROKE);
                o.setStrokeWidth(1.5f * u);
                c.drawRoundRect(r, cell * 0.25f, cell * 0.25f, o);
            }
        }
        return bmp;
    }

    public static long[] subjects(JSONObject bySubjectObj) {
        long[] out = new long[WidgetKit.SUBJECTS.length];
        if (bySubjectObj == null) return out;
        for (int i = 0; i < out.length; i++) out[i] = bySubjectObj.optLong(WidgetKit.SUBJECTS[i], 0);
        return out;
    }
}
