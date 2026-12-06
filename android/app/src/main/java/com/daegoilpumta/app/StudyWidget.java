package com.daegoilpumta.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONObject;

/**
 * 대품타 홈 화면 위젯 (2026-12-06, 사용자: "갤럭시 패드 위젯에 대품타 화면을 넣고 싶어").
 * 웹 앱이 WidgetBridgePlugin으로 넘긴 JSON(SharedPreferences)을 그린다: 오늘 순공·이번 주·인강, 공부 중이면 흐르는 시계,
 * 과목별 막대, 가까운 디데이·오늘 과제·오늘 들은 강, 타이머·플래너·인강 바로 가기.
 * 날짜가 바뀌었는데 앱을 아직 안 열었으면 오늘 숫자는 0으로 보이고 "앱을 열면 새로 고쳐져요".
 * 크기가 작으면(폭 250dp 아래) 과목 막대를, 낮으면(높이 140dp 아래) 아래 줄을 숨긴다.
 */
public class StudyWidget extends AppWidgetProvider {

    public static final String PREFS = "daepumta_widget";
    public static final String KEY = "data";
    public static final String EXTRA_PATH = "widget_path";

    private static final String[] SUBJECTS = { "국어", "영어", "수학", "사회", "과학", "역사" };
    private static final int[] BARS = { R.id.bar_kor, R.id.bar_eng, R.id.bar_math, R.id.bar_soc, R.id.bar_sci, R.id.bar_his };
    private static final int[] TIMES = { R.id.t_kor, R.id.t_eng, R.id.t_math, R.id.t_soc, R.id.t_sci, R.id.t_his };
    private static final TimeZone KST = TimeZone.getTimeZone("Asia/Seoul");

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id);
    }

    /** 모든 위젯을 다시 그린다 (웹이 새 정보를 넘겼을 때) */
    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, StudyWidget.class));
        for (int id : ids) render(context, manager, id);
    }

    private static String kstDate(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(KST);
        return f.format(new Date(ms));
    }

    /** 이번 주 월요일 (한국 날짜) */
    private static String kstMonday(long ms) {
        Calendar c = Calendar.getInstance(KST, Locale.US);
        c.setTimeInMillis(ms);
        int dow = c.get(Calendar.DAY_OF_WEEK); // 일=1 … 토=7
        int back = (dow + 5) % 7; // 월요일까지 며칠 전
        c.add(Calendar.DAY_OF_MONTH, -back);
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(KST);
        return f.format(c.getTime());
    }

    private static String hm(long sec) {
        long m = Math.round(sec / 60.0);
        long h = m / 60;
        if (h == 0) return m + "분";
        return (m % 60 == 0) ? h + "시간" : h + "시간 " + (m % 60) + "분";
    }

    private static String shortHm(long sec) {
        if (sec < 60) return "-";
        long m = sec / 60;
        return (m >= 60) ? (m / 60) + ":" + String.format(Locale.US, "%02d", m % 60) : m + "분";
    }

    private static PendingIntent open(Context context, String path, int code) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (path != null) intent.putExtra(EXTRA_PATH, path);
        return PendingIntent.getActivity(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void render(Context context, AppWidgetManager manager, int id) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.study_widget);
        long now = System.currentTimeMillis();
        String today = kstDate(now);
        JSONObject d = null;
        try {
            String raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null);
            if (raw != null) d = new JSONObject(raw);
        } catch (Exception e) {
            d = null;
        }

        v.setOnClickPendingIntent(R.id.widget_root, open(context, null, 10));
        v.setOnClickPendingIntent(R.id.btn_timer, open(context, "/timer", 11));
        v.setOnClickPendingIntent(R.id.btn_planner, open(context, "/planner", 12));
        v.setOnClickPendingIntent(R.id.btn_lectures, open(context, "/lectures", 13));

        if (d == null) {
            v.setTextViewText(R.id.today, "0분");
            v.setTextViewText(R.id.week, "대품타를 한 번 열면 공부 기록이 여기에 보여요");
            v.setTextViewText(R.id.updated, "");
            v.setViewVisibility(R.id.running_box, View.GONE);
            v.setViewVisibility(R.id.footer, View.GONE);
            for (int i = 0; i < SUBJECTS.length; i++) {
                v.setProgressBar(BARS[i], 100, 0, false);
                v.setTextViewText(TIMES[i], "-");
            }
        } else {
            boolean fresh = today.equals(d.optString("date"));
            boolean sameWeek = kstMonday(now).equals(d.optString("weekStart"));
            long todaySec = fresh ? d.optLong("todaySec", 0) : 0;
            long weekSec = sameWeek ? d.optLong("weekSec", 0) : 0;
            long lecSec = fresh ? d.optLong("todayLectureSec", 0) : 0;
            v.setTextViewText(R.id.today, hm(todaySec));
            String week = "이번 주 " + hm(weekSec) + (lecSec > 0 ? " · 오늘 인강 " + hm(lecSec) : "");
            v.setTextViewText(R.id.week, fresh ? week : week + "\n앱을 열면 새로 고쳐져요");
            long updatedAt = d.optLong("updatedAt", 0);
            if (updatedAt > 0) {
                SimpleDateFormat f = new SimpleDateFormat("a h:mm", Locale.KOREA);
                f.setTimeZone(KST);
                v.setTextViewText(R.id.updated, f.format(new Date(updatedAt)) + " 기준");
            }

            // 과목별 막대 (오늘)
            JSONObject by = fresh ? d.optJSONObject("bySubject") : null;
            long max = 1;
            for (String s : SUBJECTS) if (by != null) max = Math.max(max, by.optLong(s, 0));
            for (int i = 0; i < SUBJECTS.length; i++) {
                long sec = by != null ? by.optLong(SUBJECTS[i], 0) : 0;
                v.setProgressBar(BARS[i], 1000, (int) Math.round(sec * 1000.0 / max), false);
                v.setTextViewText(TIMES[i], shortHm(sec));
            }

            // 공부 중이면 흐르는 시계 (4시간 넘게 켜 둔 건 숨김)
            JSONObject run = d.optJSONObject("running");
            long startedAt = run != null ? run.optLong("startedAt", 0) : 0;
            if (run != null && startedAt > 0 && now - startedAt < 4L * 3600_000L && now >= startedAt) {
                v.setViewVisibility(R.id.running_box, View.VISIBLE);
                String label = run.optString("subject", "공부") + (run.optBoolean("lecture", false) ? " 인강" : "") + " 중";
                v.setTextViewText(R.id.running_label, label);
                long base = SystemClock.elapsedRealtime() - (now - startedAt);
                v.setChronometer(R.id.chrono, base, null, true);
            } else {
                v.setViewVisibility(R.id.running_box, View.GONE);
                v.setChronometer(R.id.chrono, SystemClock.elapsedRealtime(), null, false);
            }

            // 아래 줄: 디데이 · 과제 · 인강
            JSONObject dday = d.optJSONObject("dday");
            v.setTextViewText(R.id.dday, dday != null ? dday.optString("label", "") : "");
            JSONObject tasks = fresh ? d.optJSONObject("tasks") : null;
            v.setTextViewText(R.id.tasks, tasks != null && tasks.optInt("total", 0) > 0 ? "과제 " + tasks.optInt("done", 0) + "/" + tasks.optInt("total", 0) : "");
            JSONObject lec = d.optJSONObject("lectures");
            v.setTextViewText(R.id.lectures, lec != null ? lec.optString("label", "") : "");
            v.setViewVisibility(R.id.footer, View.VISIBLE);
        }

        // 크기에 따라 숨기기
        Bundle o = manager.getAppWidgetOptions(id);
        int w = o != null ? o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 300) : 300;
        int h = o != null ? o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 160) : 160;
        v.setViewVisibility(R.id.subjects_box, w >= 250 ? View.VISIBLE : View.GONE);
        if (h < 140) {
            v.setViewVisibility(R.id.footer, View.GONE);
            v.setViewVisibility(R.id.buttons, View.GONE);
        } else {
            v.setViewVisibility(R.id.buttons, View.VISIBLE);
        }

        manager.updateAppWidget(id, v);
    }
}
