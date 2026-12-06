package com.daegoilpumta.app;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONObject;

/**
 * 밤 풍경 위젯 (2026-12-06, 사용자: "공부 도시 같은 따뜻한 감성의 통계를 위젯 비율로 더").
 * 그림은 웹이 components/scenes/Scenes.tsx를 PNG로 구워 WidgetBridge.scenes로 넘긴다 → files/scene_<key>.png.
 * 그래서 앱 화면(통계 「오늘의 풍경」)과 위젯이 똑같다. 앱을 열어 둘 때마다 새로 그려진다.
 */
public abstract class SceneWidget extends WidgetKit.ArtWidget {

    /** city·desk·jars·train·moon (Scenes.tsx SCENES의 key와 같게) */
    abstract String key();

    abstract String path();

    abstract int code();

    static SceneWidget[] all() {
        return new SceneWidget[] { new CityWidget(), new DeskWidget(), new JarsWidget(), new TrainWidget(), new MoonWidget() };
    }

    static File file(Context context, String key) {
        return new File(context.getFilesDir(), "scene_" + key + ".png");
    }

    /** 웹이 넘긴 PNG 저장 (임시 파일에 쓰고 바꿔치기 — 위젯이 반쯤 쓴 파일을 읽지 않게) */
    static void save(Context context, String key, byte[] png) throws Exception {
        File tmp = new File(context.getFilesDir(), "scene_" + key + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(png);
        }
        File dst = file(context, key);
        if (!tmp.renameTo(dst)) {
            dst.delete();
            tmp.renameTo(dst);
        }
    }

    @Override
    RemoteViews build(Context context, AppWidgetManager manager, int id, JSONObject d) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_scene);
        v.setOnClickPendingIntent(R.id.widget_root, WidgetKit.open(context, path(), code()));
        File f = file(context, key());
        Bitmap bmp = f.exists() ? BitmapFactory.decodeFile(f.getAbsolutePath()) : null;
        if (bmp != null) {
            v.setImageViewBitmap(R.id.scene_img, bmp);
            v.setViewVisibility(R.id.scene_img, View.VISIBLE);
            v.setViewVisibility(R.id.scene_empty, View.GONE);
        } else {
            v.setViewVisibility(R.id.scene_img, View.GONE);
            v.setViewVisibility(R.id.scene_empty, View.VISIBLE);
        }
        return v;
    }
}
