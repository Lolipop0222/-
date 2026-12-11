package com.daegoilpumta.app;

/** 인강 위젯 — 커리 진도 고리 2×2 (SceneWidget). 그림은 웹 components/scenes/LectureScenes.tsx */
public class LectureRingWidget extends SceneWidget {
    @Override
    String key() {
        return "lec-ring";
    }

    @Override
    String path() {
        return "/lectures";
    }

    @Override
    int code() {
        return 56;
    }

    @Override
    boolean wide() {
        return false;
    }
}
