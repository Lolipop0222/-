package com.daegoilpumta.app;

/** 밤 풍경 위젯 — 반딧불 병 (SceneWidget) */
public class JarsWidget extends SceneWidget {
    @Override
    String key() {
        return "jars";
    }

    @Override
    String path() {
        return "/stats";
    }

    @Override
    int code() {
        return 52;
    }
}
