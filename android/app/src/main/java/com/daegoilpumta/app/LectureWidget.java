package com.daegoilpumta.app;

/** 인강 위젯 — 완강 레이스 (SceneWidget, 2026-12-07 사용자: "인강탭도 위젯으로"). 그림은 웹 components/scenes/LectureScenes.tsx */
public class LectureWidget extends SceneWidget {
    @Override
    String key() {
        return "lec-race";
    }

    @Override
    String path() {
        return "/lectures";
    }

    @Override
    int code() {
        return 55;
    }
}
