package com.daegoilpumta.app;

/** 밤 풍경 위젯 — 공부 도시 (SceneWidget) */
public class CityWidget extends SceneWidget {
    @Override
    String key() {
        return "city";
    }

    @Override
    String path() {
        return "/stats";
    }

    @Override
    int code() {
        return 50;
    }
}
