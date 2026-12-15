import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("android native behaviour", () => {
  test("back walks SPA history before exiting, with predictive back enabled", () => {
    const activity = read(
      "../android/app/src/main/java/com/ahmedmadni/memoflow/MainActivity.java",
    );
    expect(activity).toContain("OnBackPressedCallback");
    expect(activity).toContain("webView.canGoBack()");
    expect(activity).toContain("webView.goBack()");
    // Lock and screenshot protections stay in place.
    expect(activity).toContain("FLAG_SECURE");
    expect(activity).toContain("lockSession()");

    const manifest = read("../android/app/src/main/AndroidManifest.xml");
    expect(manifest).toContain('android:enableOnBackInvokedCallback="true"');
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain('android:usesCleartextTraffic="false"');
  });

  test("adaptive icons carry a monochrome themed layer", () => {
    for (const name of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
      const icon = read(`../android/app/src/main/res/mipmap-anydpi-v26/${name}`);
      expect(icon).toContain("<monochrome");
      expect(icon).toContain("<foreground");
      expect(icon).toContain("<background");
    }
  });

  test("dark mode launch does not flash the light splash", () => {
    const night = read("../android/app/src/main/res/values-night/styles.xml");
    expect(night).toContain("windowSplashScreenBackground");
    expect(night).toContain("#17191D");
    expect(night).toContain("postSplashScreenTheme");
  });
});
