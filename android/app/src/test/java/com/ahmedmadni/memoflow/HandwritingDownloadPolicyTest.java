package com.ahmedmadni.memoflow;

import org.junit.Test;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class HandwritingDownloadPolicyTest {
    @Test public void defaultsAndExplicitWifiOnlyRequireWifi() {
        assertTrue(HandwritingDownloadPolicy.create(true).isWifiRequired());
    }
    @Test public void mobileDataOptInDoesNotRequireWifi() {
        assertFalse(HandwritingDownloadPolicy.create(false).isWifiRequired());
    }
}
