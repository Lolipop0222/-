package com.daegoilpumta.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 복습 알림 알람이 울렸을 때, 그리고 기기를 다시 켰거나 앱을 업데이트했을 때 (ReviewNotify) */
public class ReviewAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String a = intent != null ? intent.getAction() : null;
        // 알람 · 기기를 다시 켬(꺼져 있던 동안 지나간 알림도 3시간 안이면 띄움) · 앱 업데이트 · 시간대 바뀜
        if (ReviewNotify.ACTION.equals(a) || Intent.ACTION_BOOT_COMPLETED.equals(a)) ReviewNotify.fire(ctx);
        else ReviewNotify.schedule(ctx);
    }
}
