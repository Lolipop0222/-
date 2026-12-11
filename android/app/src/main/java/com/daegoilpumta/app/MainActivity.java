package com.daegoilpumta.app;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    /** 위젯 몸통을 눌렀을 때: 켜 둔 앱이면 보던 화면 그대로 (다시 불러오지 않음) */
    static final String RESUME = "__resume";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 홈 화면 위젯으로 공부 정보를 넘기는 플러그인 (WidgetBridgePlugin) — super.onCreate 전에 등록해야 한다
        registerPlugin(WidgetBridgePlugin.class);
        // 문제집 복습 알림 (2026-12-10, ReviewNotifyPlugin)
        registerPlugin(ReviewNotifyPlugin.class);
        // 화면 꺼짐과 다른 앱으로 간 것 가리기 — 화면을 꺼도 공부 시간이 흐르게 (2026-12-11, ScreenStatePlugin)
        registerPlugin(ScreenStatePlugin.class);
        super.onCreate(savedInstanceState);
        // 앱이 꺼져 있을 때 위젯으로 열면: 그 화면을 바로 열고(?from=widget) 웹은 시작 로고 1.8초를 건너뛴다
        Intent intent = getIntent();
        String path = intent != null ? intent.getStringExtra(StudyWidget.EXTRA_PATH) : null;
        if (path != null && savedInstanceState == null) {
            intent.removeExtra(StudyWidget.EXTRA_PATH);
            String p = RESUME.equals(path) || !path.startsWith("/") ? "/" : path;
            load(p + (p.contains("?") ? "&" : "?") + "from=widget");
        }
    }

    /**
     * 앱이 켜져 있을 때 위젯을 누르면 (2026-12-06, 사용자: "위젯 눌러서 앱 들어갈 때마다 로딩이 거슬려"):
     * 예전엔 페이지를 통째로 다시 불러왔다 → 이제 웹의 window.__dpNav(path)로 화면만 바꾼다 (components/NativeBridge.tsx).
     * 몸통(RESUME)은 아무것도 안 함 = 보던 화면 그대로.
     */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null || getBridge() == null) return;
        String path = intent.getStringExtra(StudyWidget.EXTRA_PATH);
        if (path == null) return;
        intent.removeExtra(StudyWidget.EXTRA_PATH);
        if (RESUME.equals(path) || !path.startsWith("/")) return;
        final WebView web = getBridge().getWebView();
        if (web == null) return;
        final String js = "(window.__dpNav||function(p){location.assign(p)})(" + JSONObject.quote(path) + ")";
        web.post(() -> web.evaluateJavascript(js, null));
    }

    private void load(String path) {
        if (getBridge() == null) return;
        String base = getBridge().getServerUrl();
        final WebView web = getBridge().getWebView();
        if (base == null || web == null) return;
        final String url = base.replaceAll("/+$", "") + path;
        web.post(() -> web.loadUrl(url));
    }
}
