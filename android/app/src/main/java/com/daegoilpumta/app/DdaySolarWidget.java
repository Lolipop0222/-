package com.daegoilpumta.app;

/** 디데이 행성계 4×2 — 해 = 오늘, 디데이마다 행성 하나 (SceneWidget, 2026-12-11). 그림은 웹 components/scenes/DdayScenes.tsx — 날짜별로 구워 두면 SceneWidget이 오늘 것을 고른다 */
public class DdaySolarWidget extends SceneWidget {
    @Override
    String key() {
        return "dday-solar";
    }

    @Override
    String path() {
        return "/dday";
    }

    @Override
    int code() {
        return 59;
    }
}
