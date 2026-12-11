package com.daegoilpumta.app;

/** 디데이 모래시계 2×2 — 위 모래 = 남은 날 (SceneWidget, 2026-12-11). 그림은 웹 components/scenes/DdayScenes.tsx — 날짜별로 구워 두면 SceneWidget이 오늘 것을 고른다 */
public class DdaySandWidget extends SceneWidget {
    @Override
    String key() {
        return "dday-sand";
    }

    @Override
    String path() {
        return "/dday";
    }

    @Override
    int code() {
        return 58;
    }

    @Override
    boolean wide() {
        return false;
    }
}
