package com.ahmedmadni.memoflow;

import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import android.view.WindowManager;
import android.webkit.WebView;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        WebView.setWebContentsDebuggingEnabled(false);
        registerPlugin(MemoFlowAuthPlugin.class);
        registerPlugin(MemoFlowAppLockPlugin.class);
        registerPlugin(MemoFlowBackupPlugin.class);
        registerPlugin(MemoFlowAutofillPlugin.class);
        registerPlugin(MemoFlowFloatingPlugin.class);
        registerPlugin(MemoFlowDeviceSettingsPlugin.class);
        registerPlugin(MemoFlowHandwritingPlugin.class);
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        // Keep CSS sizing deterministic; the responsive scale is controlled by the bundled UI.
        getBridge().getWebView().getSettings().setTextZoom(100);
        // Back walks the SPA history first; only the root screen exits.
        // The app-lock gate is a UI overlay, so history navigation can never
        // reveal account content while locked.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge().getWebView();
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
    }

    @Override
    public void onStop() {
        super.onStop();
        if (!isChangingConfigurations()) MemoFlowAppLockPlugin.lockSession();
    }
}
