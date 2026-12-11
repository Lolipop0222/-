package com.daegoilpumta.app;

/** 밤 풍경 위젯 — 공부 열차 (SceneWidget) */
public class TrainWidget extends SceneWidget {
    @Override
    String key() {
        return "train";
    }

    @Override
    String path() {
        return "/stats";
    }

    @Override
    int code() {
        return 53;
    }
}
