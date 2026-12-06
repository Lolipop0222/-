package com.daegoilpumta.app;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 홈 화면 위젯으로 공부 정보를 넘기는 플러그인 (WidgetBridgePlugin) — super.onCreate 전에 등록해야 한다
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
    }

    /** 위젯의 「타이머」·「플래너」·「인강」 버튼 → 그 화면을 연다 (extra widget_path) */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null || getBridge() == null) return;
        String path = intent.getStringExtra(StudyWidget.EXTRA_PATH);
        String base = getBridge().getServerUrl();
        if (path == null || base == null || !path.startsWith("/")) return;
        intent.removeExtra(StudyWidget.EXTRA_PATH);
        final WebView web = getBridge().getWebView();
        final String url = base.replaceAll("/+$", "") + path;
        if (web != null) web.post(() -> web.loadUrl(url));
    }
}
