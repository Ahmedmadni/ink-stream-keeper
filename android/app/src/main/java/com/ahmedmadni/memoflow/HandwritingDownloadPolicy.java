package com.ahmedmadni.memoflow;

import com.google.mlkit.common.model.DownloadConditions;

/** Explicit model-download network policy. Wi-Fi is the safe default. */
final class HandwritingDownloadPolicy {
    static DownloadConditions create(boolean wifiOnly) {
        DownloadConditions.Builder builder = new DownloadConditions.Builder();
        if (wifiOnly) builder.requireWifi();
        return builder.build();
    }
    private HandwritingDownloadPolicy() {}
}
