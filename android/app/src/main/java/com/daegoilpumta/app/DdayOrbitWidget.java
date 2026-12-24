package com.daegoilpumta.app;

/** 디데이 공전 2×2 — 궤도 한 바퀴 = 디데이까지의 기간 (SceneWidget, 2026-12-11). 그림은 웹 components/scenes/DdayScenes.tsx — 날짜별로 구워 두면 SceneWidget이 오늘 것을 고른다 */
public class DdayOrbitWidget extends SceneWidget {
    @Override
    String key() {
        return "dday-orbit";
    }

    @Override
    String path() {
        return "/dday";
    }

    @Override
    int code() {
        return 57;
    }

    @Override
    boolean wide() {
        return false;
    }
}
