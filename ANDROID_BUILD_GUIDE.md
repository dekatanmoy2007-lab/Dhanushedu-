# Dhanush Tuition Center — Standalone Android App Build Guide (No Chrome)

This setup wraps **Dhanush Tuition Center** in an **Android System WebView** using **Capacitor**, so the app:
- Opens directly as its own standalone Android app (no Chrome address bar, no *"Running in Chrome"* message).
- Uses your existing React + Express backend, PostgreSQL database, notes, attendance, exams, receipts, and WhatsApp features without rewriting them.
- Keeps `package.json` and `bun.lock` untouched so your web/Cloudflare deployments continue working normally.

> **Important:** Real `.apk` and Play Store `.aab` binaries must be compiled using **Android Studio** (or Gradle + JDK) on your computer.

---

## 1. Prerequisites (On Your PC / Mac)
1. **Node.js** (v20+) — https://nodejs.org
2. **Android Studio** (latest, includes JDK + Android SDK) — https://developer.android.com/studio

---

## 2. Update Your Live URL (Before Building)
Open `capacitor.config.json` and verify:
- **`appId`**: Keep `studio.ai.dhanush_tuition_center.twa` if your Google Play Console listing already uses it (changing it later creates a new app).
- **`server.url`**: Point this to your **published/public production HTTPS URL** (no AI Studio preview auth redirect), so every `/api/*` route, login, PDF export, and file upload works directly inside the app.

---

## 3. Generate the Android Project
Download / clone this repository to your computer, open a terminal inside the project folder, and run:

```bash
# Build the web assets (also copies dist/ into the wrapper if needed)
npm install
npm run build

# Install Capacitor locally for Android packaging
npm install --no-save @capacitor/core @capacitor/cli @capacitor/android

# Create the native Android Studio project
npx cap add android
npx cap sync android

# Open the project in Android Studio
npx cap open android
```

---

## 4. Handle WhatsApp, Phone, SMS & Back Button (Recommended)
Inside `android/app/src/main/java/studio/ai/dhanush_tuition_center/twa/MainActivity.java`, add intent handling so `wa.me`, `tel:`, and `sms:` links open WhatsApp / Dialer / Messages directly:

```java
package studio.ai.dhanush_tuition_center.twa;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView webView = getBridge().getWebView();
        webView.setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String url = uri.toString();
                if (url.startsWith("https://wa.me/")
                        || url.startsWith("whatsapp:")
                        || url.startsWith("tel:")
                        || url.startsWith("sms:")
                        || url.startsWith("mailto:")) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                    }
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }
        });
    }
}
```

### Login Note Inside WebView
- **Student Login (Username + Password)** and **Teacher Login (Permanent Teacher ID + Password)** work directly inside Android WebView.
- Google blocks OAuth **popups** inside standard Android WebViews (`disallowed_useragent`). Teachers should sign in inside the Android app using their **Permanent Teacher ID + Password** (configured under **Teacher → Security & App**).

---

## 5. Build `.APK` (For Direct Mobile Testing)
In Android Studio:
1. Wait for Gradle Sync to finish.
2. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
3. Copy the generated file from:
   `android/app/build/outputs/apk/debug/app-debug.apk`
   Install it directly on your Android phone for testing.

*(Optional)* Upload the signed `.apk` to Google Drive / GitHub Releases and paste its link in **Teacher → Security & App** so students can download it from inside the app.

---

## 6. Build Signed `.AAB` (Mandatory for Google Play Console)
In Android Studio:
1. Click **Build → Generate Signed Bundle / APK...**
2. Select **Android App Bundle** → **Next**.
3. Click **Create new...** to create your release keystore (`.jks`):
   - **Save this `.jks` file and passwords safely!** You must use the exact same keystore for every future update.
4. Choose **release** build variant → **Create**.
5. Upload the generated file to **Google Play Console**:
   `android/app/build/outputs/bundle/release/app-release.aab`

---

## 7. App Icon & Splash Screen
Replace the default launcher icons in Android Studio with your logo:
1. Right-click **`app/res`** → **New → Image Asset**.
2. Choose **Launcher Icons (Adaptive and Legacy)** and select `public/pwa-512x512.png`.
3. Click **Next → Finish**.

After adding your icons or changing `capacitor.config.json`, run `npx cap sync android` before rebuilding.
