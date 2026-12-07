package com.daegoilpumta.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.Build;
import android.util.SizeF;
import android.os.Bundle;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONObject;

/**
 * 위젯들이 같이 쓰는 것 (2026-12-06): 웹이 넘긴 JSON 읽기, 한국 날짜, 시간 글자, 앱 열기, 모든 위젯 다시 그리기.
 * 위젯 종류: StudyWidget(오늘 공부) · WeekWidget(이번 주 그래프) · RingWidget(오늘 링) · GrassWidget(공부 잔디)
 *            · DdayWidget(디데이) · QuickWidget(빠른 시작)
 *            · 밤 풍경 SceneWidget: CityWidget · DeskWidget · JarsWidget · TrainWidget · MoonWidget · 인강 LectureWidget · LectureRingWidget
 */
public final class WidgetKit {

    private WidgetKit() {}

    public static final String[] SUBJECTS = { "국어", "영어", "수학", "사회", "과학", "역사" };
    /** 앱 기본 다크 테마 과목 색 (app/globals.css --s-*) */
    public static final int[] COLORS = { 0xFFFF8A7A, 0xFF3DDC84, 0xFF7C8CFF, 0xFFFFB547, 0xFF4CC9F0, 0xFFC792EA };
    public static final int TEXT = 0xFFF1F3F7;
    public static final int MUTED = 0xFF8B93A5;
    public static final int FAINT = 0xFF5B6375;
    public static final int LINE = 0xFF262B37;
    public static final int SURFACE2 = 0xFF1C202A;
    public static final int ACCENT = 0xFF7C8CFF;
    public static final int LIVE = 0xFF3DDC84;
    public static final int WARN = 0xFFFFB547;

    private static final TimeZone KST = TimeZone.getTimeZone("Asia/Seoul");

    public static JSONObject load(Context context) {
        try {
            String raw = context.getSharedPreferences(StudyWidget.PREFS, Context.MODE_PRIVATE).getString(StudyWidget.KEY, null);
            return raw != null ? new JSONObject(raw) : null;
        } catch (Exception e) {
            return null;
        }
    }

    public static String kstDate(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(KST);
        return f.format(new Date(ms));
    }

    /** 오늘 날짜로 만든 정보인가 (아니면 앱을 아직 안 열었음) */
    public static boolean fresh(JSONObject d) {
        return d != null && kstDate(System.currentTimeMillis()).equals(d.optString("date"));
    }

    /** 웹이 정보를 넘긴 날부터 오늘까지 며칠 지났나 (한국 날짜) */
    public static int daysSince(JSONObject d) {
        if (d == null) return 0;
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            f.setTimeZone(KST);
            long b = f.parse(d.optString("date")).getTime();
            long t = f.parse(kstDate(System.currentTimeMillis())).getTime();
            return Math.max(0, (int) Math.round((t - b) / 86400000.0));
        } catch (Exception e) {
            return 0;
        }
    }

    public static String hm(long sec) {
        long m = Math.round(sec / 60.0);
        long h = m / 60;
        if (h == 0) return m + "분";
        return (m % 60 == 0) ? h + "시간" : h + "시간 " + (m % 60) + "분";
    }

    /** 9000 → "2.5h", 1800 → "30m" */
    public static String shortH(long sec) {
        if (sec <= 0) return "";
        if (sec < 3600) return (sec / 60) + "m";
        double h = sec / 3600.0;
        return (h >= 10 ? String.valueOf(Math.round(h)) : String.format(Locale.US, "%.1f", h)) + "h";
    }

    public static PendingIntent open(Context context, String path, int code) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.putExtra(StudyWidget.EXTRA_PATH, path != null ? path : MainActivity.RESUME);
        return PendingIntent.getActivity(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * 위젯이 지금 화면 방향에서 실제로 보이는 크기(dp) — { 가로, 세로, 정확하면 1 }. 모르면 null.
     * Android 12+는 런처가 방향별 실제 크기 목록(OPTION_APPWIDGET_SIZES)을 준다 → 지금 가로 화면이면 가장 넓은 것,
     * 세로 화면이면 가장 좁은 것. 그 전 안드로이드는 min/max 값으로 짐작(가로 = 최대 너비 × 최소 높이, 세로 = 최소 너비 × 최대 높이).
     * 2026-12-07 갤럭시 탭에서 짐작한 크기가 실제보다 좁아 그림 위아래가 잘렸다.
     */
    @SuppressWarnings("deprecation")
    public static float[] realDp(Context context, Bundle o) {
        if (o == null) return null;
        boolean land = context.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        if (Build.VERSION.SDK_INT >= 31) {
            java.util.ArrayList<SizeF> sizes = null;
            try {
                sizes = Build.VERSION.SDK_INT >= 33
                    ? o.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF.class)
                    : o.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            } catch (RuntimeException e) {
                sizes = null;
            }
            SizeF best = null;
            if (sizes != null) {
                for (SizeF s : sizes) {
                    if (s == null || s.getWidth() <= 0 || s.getHeight() <= 0) continue;
                    if (best == null) {
                        best = s;
                        continue;
                    }
                    float a = s.getWidth() / s.getHeight();
                    float b = best.getWidth() / best.getHeight();
                    if (land ? a > b : a < b) best = s;
                }
            }
            if (best != null) return new float[] { best.getWidth(), best.getHeight(), 1 };
        }
        int minW = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int maxW = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0);
        int minH = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
        int maxH = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        int w = land ? (maxW > 0 ? maxW : minW) : (minW > 0 ? minW : maxW);
        int h = land ? (minH > 0 ? minH : maxH) : (maxH > 0 ? maxH : minH);
        if (w <= 0 || h <= 0) return null;
        return new float[] { w, h, 0 };
    }

    /** 위젯 크기(px) — 너비·높이 dp를 화면 밀도로. 너무 크면 줄인다 (위젯 그림 메모리 한도) */
    public static int[] sizePx(Context context, AppWidgetManager manager, int id, int defW, int defH) {
        float[] r = realDp(context, manager.getAppWidgetOptions(id));
        int w = r != null ? Math.round(r[0]) : 0;
        int h = r != null ? Math.round(r[1]) : 0;
        if (w <= 0) w = defW;
        if (h <= 0) h = defH;
        float dens = context.getResources().getDisplayMetrics().density;
        float scale = Math.min(dens, Math.min(1000f / w, 700f / h));
        return new int[] { Math.max(60, Math.round(w * scale)), Math.max(40, Math.round(h * scale)), Math.round(scale * 100) };
    }

    /** 웹이 새 정보를 넘기면 모든 종류의 위젯을 다시 그린다 */
    public static void updateAll(Context context) {
        StudyWidget.updateAll(context);
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        java.util.List<ArtWidget> kinds = new java.util.ArrayList<>(java.util.Arrays.asList(new WeekWidget(), new RingWidget(), new GrassWidget(), new DdayWidget(), new QuickWidget()));
        kinds.addAll(java.util.Arrays.asList(SceneWidget.all()));
        for (ArtWidget k : kinds) {
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, k.getClass()));
            for (int id : ids) k.render(context, manager, id);
        }
    }

    /** 이번 주 월요일 (한국 날짜) */
    public static String kstMonday(long ms) {
        Calendar c = Calendar.getInstance(KST, Locale.US);
        c.setTimeInMillis(ms);
        int back = (c.get(Calendar.DAY_OF_WEEK) + 5) % 7;
        c.add(Calendar.DAY_OF_MONTH, -back);
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(KST);
        return f.format(c.getTime());
    }

    /** 위젯 하나 그리기의 공통 틀 */
    public abstract static class ArtWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
            for (int id : ids) render(context, manager, id);
        }

        @Override
        public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
            render(context, manager, id);
        }

        void render(Context context, AppWidgetManager manager, int id) {
            try {
                manager.updateAppWidget(id, build(context, manager, id, load(context)));
            } catch (Exception e) {
                // 그리다가 문제가 나도 홈 화면이 멈추지 않게
            }
        }

        abstract RemoteViews build(Context context, AppWidgetManager manager, int id, JSONObject d);
    }
}
