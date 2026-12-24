package com.daegoilpumta.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Calendar;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 밤 풍경 위젯 (2026-12-06, 사용자: "공부 도시 같은 따뜻한 감성의 통계를 위젯 비율로 더").
 * 그림은 웹이 components/scenes/*를 PNG로 구워 WidgetBridge.scenes로 넘긴다 → 앱 화면(통계 「오늘의 풍경」)과 위젯이 똑같다.
 *
 * 움직임 (2026-12-06 이어서, 사용자: "기차가 달리지 않고 반딧불이 움직이지 않아 아쉬워"):
 *   웹이 한 바퀴(4.8초)를 24장으로 구워 넘기면 files/scenes/<key>/f0.png … f23.png 로 저장하고(내용은 WebP),
 *   ViewFlipper가 150ms마다 한 장씩 넘긴다(화면이 꺼지면 ViewFlipper가 알아서 멈춤).
 *   그림은 비트맵으로 넘기지 않고 FileProvider 주소(content://)로 넘긴다 — 여러 장을 비트맵으로 넣으면
 *   위젯 갱신 한 번의 크기 제한(1MB 안팎)을 넘기 때문. 런처(홈 화면 앱)에 읽기 권한을 준다.
 *
 * 그림 고르기 (사용자: "위젯은 내가 설정한 통계가 보이도록"): 위젯마다 scene_for_<id>에 고른 그림 key를 저장한다
 *   (SceneConfigActivity — 위젯을 길게 눌러 「설정」). 고르지 않았으면 그 위젯 종류의 기본 그림(key()).
 *
 * 시간대 (2026-12-07, 사용자: "위젯에서 시간에 따라서 바깥 낮과 밤 풍경이 달라지도록"):
 *   웹이 풍경을 새벽·낮·노을·밤 네 벌로 구워 <key>--dawn 같은 이름으로 넘긴다(installed()의 _v 5). 그리면서 지금 한국 시각의
 *   시간대(phaseNow — 웹 kit.tsx phaseOf와 같은 경계 4·7·17·20시)를 골라 보여 주고, 다음 경계에 다시 그리도록 알람을 건다
 *   (앱을 안 열어도 바뀜). 그 시간대 그림이 없으면(통계 그림·늘 밤인 그림·예전 웹) <key> 한 벌을 쓴다.
 *
 * 날짜별 그림 (2026-12-11, 디데이 — 사용자: "디데이 위젯, 모래시계가 떨어진다던가 행성 공전"):
 *   디데이 숫자는 날이 바뀌면 달라지므로 웹이 앞으로 2주치를 <key>--d20261211 처럼 날짜별로 구워 넘기고(installed()의 _v 6),
 *   그릴 때 오늘(한국 날짜) 것을 고른다(datedKey). 자정에도 다시 그린다. 지난 날짜 그림은 새로 받을 때 지운다.
 */
public abstract class SceneWidget extends WidgetKit.ArtWidget {

    static final String PREFS = "daepumta_scenes";

    /** 이 위젯 종류의 기본 그림 (components/scenes/registry.ts의 key와 같게) */
    abstract String key();

    abstract String path();

    abstract int code();

    /** 가로 4×2 그림을 쓰나 (false = 정사각 2×2, MoonWidget) */
    boolean wide() {
        return true;
    }

    static SceneWidget[] all() {
        return new SceneWidget[] { new CityWidget(), new DeskWidget(), new JarsWidget(), new TrainWidget(), new MoonWidget(), new LectureWidget(), new LectureRingWidget(), new DdayOrbitWidget(), new DdaySandWidget(), new DdaySolarWidget() };
    }

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** 이 위젯이 보여 줄 그림 key */
    String sceneFor(Context context, int id) {
        String k = prefs(context).getString("scene_for_" + id, null);
        if (k == null || k.isEmpty()) return key();
        // 앱에서 없어진 그림을 골라 두었으면 이 위젯의 기본 그림으로
        JSONArray c = catalog(context);
        for (int i = 0; i < c.length(); i++) {
            JSONObject o = c.optJSONObject(i);
            if (o != null && k.equals(o.optString("key"))) return k;
        }
        return key();
    }

    static void choose(Context context, int id, String key) {
        prefs(context).edit().putString("scene_for_" + id, key).apply();
    }

    /** 예전(한 장) 그림 파일 */
    static File legacyFile(Context context, String key) {
        return new File(context.getFilesDir(), "scene_" + key + ".png");
    }

    static File dir(Context context, String key) {
        return new File(new File(context.getFilesDir(), "scenes"), key);
    }

    static boolean has(Context context, String key) {
        return prefs(context).getInt("scene_n_" + folderKey(context, key), 0) > 0 || legacyFile(context, key).exists();
    }

    static final String[] PHASES = { "night", "dawn", "day", "dusk" };

    /** 지금 한국 시각의 시간대 — 새벽 4~7시, 낮 7~17시, 노을 17~20시, 나머지 밤 */
    static String phaseNow() {
        int h = Calendar.getInstance(TimeZone.getTimeZone("Asia/Seoul")).get(Calendar.HOUR_OF_DAY);
        return h >= 4 && h < 7 ? "dawn" : h >= 7 && h < 17 ? "day" : h >= 17 && h < 20 ? "dusk" : "night";
    }

    /** 오늘 한국 날짜 "20261211" */
    static String todayYmd() {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("Asia/Seoul"));
        return String.format(java.util.Locale.ROOT, "%04d%02d%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    /** 날짜별 그림 중 오늘 것(없으면 오늘 전 가장 늦은 것, 그것도 없으면 가장 이른 것) — 날짜별 그림이 없으면 null */
    static String datedKey(SharedPreferences p, String key) {
        String prefix = "scene_n_" + key + "--d";
        String today = todayYmd();
        String lo = null;
        String hi = null;
        for (Map.Entry<String, ?> e : p.getAll().entrySet()) {
            String name = e.getKey();
            if (!name.startsWith(prefix) || !(e.getValue() instanceof Integer) || (Integer) e.getValue() <= 0) continue;
            String ymd = name.substring(prefix.length());
            if (ymd.compareTo(today) <= 0) {
                if (lo == null || ymd.compareTo(lo) > 0) lo = ymd;
            } else if (hi == null || ymd.compareTo(hi) < 0) hi = ymd;
        }
        String pick = lo != null ? lo : hi;
        return pick == null ? null : key + "--d" + pick;
    }

    /** 이 그림의 저장 이름 — 날짜별 그림이면 오늘 것, 지금 시간대 것이 있으면 그것, 없으면 한 벌짜리, 그것도 없으면 아무 시간대나 */
    static String folderKey(Context context, String key) {
        SharedPreferences p = prefs(context);
        String dated = datedKey(p, key);
        if (dated != null) return dated;
        String now = key + "--" + phaseNow();
        if (p.getInt("scene_n_" + now, 0) > 0) return now;
        if (p.getInt("scene_n_" + key, 0) > 0) return key;
        for (String ph : PHASES) if (p.getInt("scene_n_" + key + "--" + ph, 0) > 0) return key + "--" + ph;
        return key;
    }

    /** 다음 시간대 경계(한국 4·7·17·20시)와 자정(디데이 날짜별 그림)에 그림 위젯들을 다시 그린다 — 대략 맞으면 되니 정확한 알람이 아닌 set() */
    static void scheduleNext(Context context) {
        try {
            Calendar c = Calendar.getInstance(TimeZone.getTimeZone("Asia/Seoul"));
            int h = c.get(Calendar.HOUR_OF_DAY);
            int next = h < 4 ? 4 : h < 7 ? 7 : h < 17 ? 17 : h < 20 ? 20 : 24;
            c.set(Calendar.HOUR_OF_DAY, 0);
            c.set(Calendar.MINUTE, 0);
            c.set(Calendar.SECOND, 5);
            c.set(Calendar.MILLISECOND, 0);
            c.add(Calendar.HOUR_OF_DAY, next);
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            SceneWidget[] ws = all();
            for (int i = 0; i < ws.length; i++) {
                ComponentName cn = new ComponentName(context, ws[i].getClass());
                int[] ids = manager.getAppWidgetIds(cn);
                if (ids == null || ids.length == 0) continue;
                Intent it = new Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).setComponent(cn).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
                PendingIntent pi = PendingIntent.getBroadcast(context, 7700 + i, it, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                am.set(AlarmManager.RTC, c.getTimeInMillis(), pi);
            }
        } catch (Exception ignored) {
        }
    }

    /** 웹이 넘긴 PNG들 저장 — 임시 폴더에 다 쓴 뒤 바꿔치기(위젯이 반쯤 쓴 그림을 읽지 않게) */
    static void saveFrames(Context context, String key, List<byte[]> pngs) throws Exception {
        if (!key.matches("[a-z0-9_-]{1,32}") || pngs.isEmpty()) throw new IllegalArgumentException("key");
        File root = new File(context.getFilesDir(), "scenes");
        root.mkdirs();
        File tmp = new File(root, key + ".tmp");
        deleteDir(tmp);
        tmp.mkdirs();
        for (int i = 0; i < pngs.size(); i++) {
            try (FileOutputStream out = new FileOutputStream(new File(tmp, "f" + i + ".png"))) {
                out.write(pngs.get(i));
            }
        }
        File dst = dir(context, key);
        File old = new File(root, key + ".old");
        deleteDir(old);
        if (dst.exists() && !dst.renameTo(old)) deleteDir(dst);
        if (!tmp.renameTo(dst)) throw new IllegalStateException("rename");
        deleteDir(old);
        SharedPreferences.Editor ed = prefs(context).edit();
        ed.putInt("scene_n_" + key, pngs.size()).putLong("scene_ver_" + key, System.currentTimeMillis());
        // 날짜별 그림이면 같은 그림의 지난 날짜들을 지운다
        int at = key.indexOf("--d");
        if (at > 0 && key.length() == at + 11) {
            String prefix = "scene_n_" + key.substring(0, at) + "--d";
            String today = todayYmd();
            for (String name : prefs(context).getAll().keySet()) {
                if (!name.startsWith(prefix) || name.substring(prefix.length()).compareTo(today) >= 0) continue;
                String gone = name.substring("scene_n_".length());
                deleteDir(dir(context, gone));
                ed.remove(name).remove("scene_ver_" + gone);
            }
        }
        ed.apply();
    }

    static void deleteDir(File d) {
        File[] fs = d.listFiles();
        if (fs != null) for (File f : fs) f.delete();
        d.delete();
    }

    /** 고른 그림 목록 (웹이 catalog로 넘긴 것) — 아직 없으면 기본 5장 */
    static JSONArray catalog(Context context) {
        try {
            String s = prefs(context).getString("catalog", null);
            if (s != null) return new JSONArray(s);
        } catch (Exception ignored) {
        }
        JSONArray a = new JSONArray();
        String[][] base = { { "city", "공부 도시", "1" }, { "desk", "공부방 창가", "1" }, { "jars", "반딧불 병", "1" }, { "train", "공부 열차", "1" }, { "moon", "오늘의 달", "0" } };
        try {
            for (String[] b : base) a.put(new JSONObject().put("key", b[0]).put("title", b[1]).put("wide", "1".equals(b[2])).put("candidate", false));
        } catch (Exception ignored) {
        }
        return a;
    }

    static String pathOf(Context context, String key, String fallback) {
        JSONArray c = catalog(context);
        for (int i = 0; i < c.length(); i++) {
            JSONObject o = c.optJSONObject(i);
            if (o != null && key.equals(o.optString("key"))) return o.optString("path", fallback);
        }
        return fallback;
    }

    /** 홈 화면 앱(런처)들에 그림 읽기 권한을 준다 */
    static void grant(Context context, Uri uri) {
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        for (ResolveInfo r : context.getPackageManager().queryIntentActivities(home, 0)) {
            try {
                context.grantUriPermission(r.activityInfo.packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        SharedPreferences.Editor e = prefs(context).edit();
        for (int id : ids) e.remove("scene_for_" + id);
        e.apply();
    }

    @Override
    RemoteViews build(Context context, AppWidgetManager manager, int id, JSONObject d) {
        String k = sceneFor(context, id);
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_scene);
        // 위젯마다 고른 그림이 달라 열 화면도 다를 수 있다 → 요청 코드를 위젯마다 다르게
        v.setOnClickPendingIntent(R.id.widget_root, WidgetKit.open(context, pathOf(context, k, path()), code() * 10000 + (id % 10000)));
        scheduleNext(context);
        String fk = folderKey(context, k); // 지금 시간대 그림
        int n = prefs(context).getInt("scene_n_" + fk, 0);
        long ver = prefs(context).getLong("scene_ver_" + fk, 0);
        v.removeAllViews(R.id.scene_flip);
        boolean shown = false;
        if (n > 0) {
            try {
                String auth = context.getPackageName() + ".fileprovider";
                for (int i = 0; i < n; i++) {
                    File f = new File(dir(context, fk), "f" + i + ".png");
                    // ?v= 를 붙여 주소가 바뀌어야 런처가 예전 그림을 다시 쓰지 않는다 (FileProvider는 ? 뒤를 무시)
                    Uri uri = FileProvider.getUriForFile(context, auth, f).buildUpon().appendQueryParameter("v", Long.toString(ver)).build();
                    grant(context, uri);
                    RemoteViews frame = new RemoteViews(context.getPackageName(), R.layout.widget_scene_frame);
                    frame.setImageViewUri(R.id.scene_frame, uri);
                    v.addView(R.id.scene_flip, frame);
                }
                shown = true;
            } catch (Exception e) {
                v.removeAllViews(R.id.scene_flip);
            }
        }
        if (!shown) {
            // 예전 APK가 저장한 한 장, 또는 주소로 못 넘길 때: 첫 장을 비트맵으로
            File f = n > 0 ? new File(dir(context, fk), "f0.png") : legacyFile(context, k);
            Bitmap bmp = f.exists() ? BitmapFactory.decodeFile(f.getAbsolutePath()) : null;
            if (bmp != null) {
                RemoteViews frame = new RemoteViews(context.getPackageName(), R.layout.widget_scene_frame);
                frame.setImageViewBitmap(R.id.scene_frame, bmp);
                v.addView(R.id.scene_flip, frame);
                shown = true;
            }
        }
        v.setViewVisibility(R.id.scene_flip, shown ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.scene_empty, shown ? View.GONE : View.VISIBLE);
        return v;
    }
}
