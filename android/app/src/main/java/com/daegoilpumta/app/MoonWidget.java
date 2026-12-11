package com.daegoilpumta.app;

/** 밤 풍경 위젯 — 오늘의 달 (SceneWidget) */
public class MoonWidget extends SceneWidget {
    @Override
    String key() {
        return "moon";
    }

    @Override
    String path() {
        return "/timer";
    }

    @Override
    int code() {
        return 54;
    }

    @Override
    boolean wide() {
        return false;
    }
}
