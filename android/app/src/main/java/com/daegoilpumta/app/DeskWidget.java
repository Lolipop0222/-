package com.daegoilpumta.app;

/** 밤 풍경 위젯 — 공부방 창가 (SceneWidget) */
public class DeskWidget extends SceneWidget {
    @Override
    String key() {
        return "desk";
    }

    @Override
    String path() {
        return "/timer";
    }

    @Override
    int code() {
        return 51;
    }
}
