package com.daegoilpumta.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 문제집 복습 알림 (2026-12-10, 사용자: "루틴에 문제집을 등록하면 … 복습 알림까지").
 * 웹(components/ReviewNotifySync.tsx)이 앞으로 14일 동안 보낼 알림을 시각까지 계산해 넘기면(ReviewNotifyPlugin.schedule)
 * 여기서 prefs에 저장하고 가장 가까운 하나만 AlarmManager에 건다. 울리면(ReviewAlarmReceiver) 그 시각까지 된 알림을 띄우고 다음 것을 건다.
 * 앱을 안 열어도 미리 계산해 둔 날짜별 복습 수로 알린다. 기기를 다시 켜면 다시 건다.
 */
public final class ReviewNotify {
    static final String PREFS = "daepumta_review";
    static final String CHANNEL = "review";
    static final String ACTION = "com.daegoilpumta.app.REVIEW_ALARM";

    private ReviewNotify() {}

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** 웹이 넘긴 알림 목록 저장 후 다시 걸기. events = [{at: ms, id: int, title, text, path}] */
    static void save(Context ctx, JSONArray events) {
        prefs(ctx).edit().putString("events", events.toString()).apply();
        schedule(ctx);
    }

    static JSONArray events(Context ctx) {
        try {
            return new JSONArray(prefs(ctx).getString("events", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static PendingIntent alarmIntent(Context ctx) {
        Intent i = new Intent(ctx, ReviewAlarmReceiver.class).setAction(ACTION);
        return PendingIntent.getBroadcast(ctx, 8800, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** 지금보다 뒤의 가장 가까운 알림 하나를 건다 (없으면 취소) */
    static void schedule(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = alarmIntent(ctx);
        am.cancel(pi);
        long now = System.currentTimeMillis();
        long next = Long.MAX_VALUE;
        JSONArray ev = events(ctx);
        for (int i = 0; i < ev.length(); i++) {
            long at = ev.optJSONObject(i) != null ? ev.optJSONObject(i).optLong("at", 0) : 0;
            if (at > now && at < next) next = at;
        }
        prefs(ctx).edit().putLong("next", next == Long.MAX_VALUE ? 0 : next).apply();
        if (next == Long.MAX_VALUE) return;
        try {
            // 정확한 알람 권한이 없으면(Android 12+ 기본) 몇 분 늦을 수 있는 방식으로
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        }
    }

    /** 정확한 시각 알람을 걸 수 있는지 (Android 12+는 권한, 13+는 USE_EXACT_ALARM으로 자동) */
    static boolean exact(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        return am != null && (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms());
    }

    /**
     * 알람이 울렸을 때, 그리고 기기를 다시 켰을 때: 아직 안 띄운 것 중 시각이 된 것(3시간 안)을 띄우고 다음 것을 건다.
     * 같은 종류(id/1000)가 여럿 밀렸으면 가장 늦은 것 하나만 (복습 알림과 3시간 뒤 다시 알림이 한꺼번에 뜨지 않게).
     */
    static void fire(Context ctx) {
        long now = System.currentTimeMillis();
        long last = prefs(ctx).getLong("last", 0);
        JSONArray ev = events(ctx);
        java.util.HashMap<Integer, JSONObject> due = new java.util.HashMap<>();
        for (int i = 0; i < ev.length(); i++) {
            JSONObject e = ev.optJSONObject(i);
            if (e == null) continue;
            long at = e.optLong("at", 0);
            if (at <= last || at > now + 1000 || now - at > 3 * 3600_000L) continue;
            int kind = e.optInt("id", 1) / 1000;
            if (kind == 2) kind = 1; // 다시 알림은 그날 복습 알림과 같은 줄
            JSONObject prev = due.get(kind);
            if (prev == null || prev.optLong("at", 0) < at) due.put(kind, e);
        }
        for (JSONObject e : due.values()) {
            show(ctx, e.optInt("id", 1), e.optString("title", "대품타"), e.optString("text", ""), e.optString("path", "/review"));
        }
        prefs(ctx).edit().putLong("last", now + 1000).apply();
        schedule(ctx);
    }

    static void channel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel c = new NotificationChannel(CHANNEL, "복습 알림", NotificationManager.IMPORTANCE_DEFAULT);
        c.setDescription("오늘 다시 풀 문제집 문제, 채점할 분량, 시험 전 마지막 점검");
        nm.createNotificationChannel(c);
    }

    static boolean enabled(Context ctx) {
        return NotificationManagerCompat.from(ctx).areNotificationsEnabled();
    }

    static void show(Context ctx, int id, String title, String text, String path) {
        if (!enabled(ctx)) return;
        channel(ctx);
        Intent open = new Intent(ctx, MainActivity.class)
            .putExtra(StudyWidget.EXTRA_PATH, path.startsWith("/") ? path : "/review")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 8900 + (id % 100), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_review)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        try {
            NotificationManagerCompat.from(ctx).notify(id, b.build());
        } catch (SecurityException e) {
            // 알림 권한이 없으면 조용히 넘어감
        }
    }
}
