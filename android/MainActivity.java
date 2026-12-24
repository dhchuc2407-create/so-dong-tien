package vn.sodongtien.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Khung chứa app web nằm sẵn trong APK. Không tải gì từ mạng. */
public class MainActivity extends Activity {
    // Tên miền Google dành riêng cho nội dung trong APK. Cần https để trình duyệt cho dùng bộ mã hóa.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK = 1, SAVE = 2;

    private WebView web;
    private ValueCallback<Uri[]> picked;
    private String pendingText;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.page));
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !HOST.equals(r.getUrl().getHost());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (HOST.equals(u.getHost()) && u.getPath() != null) {
                try {
                    String p = u.getPath().substring(1);
                    return new WebResourceResponse(mime(p), "utf-8", getAssets().open("www/" + p));
                } catch (IOException e) {
                    // Không có file này trong APK: trả về 404 bên dưới.
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
        }
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".webmanifest")) return "application/manifest+json";
        return "application/octet-stream";
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (picked != null) picked.onReceiveValue(null);
            picked = cb;
            // Nhiều máy không nhận đúng kiểu file .json nên cho chọn mọi loại; app tự kiểm tra nội dung.
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            try {
                startActivityForResult(i, PICK);
            } catch (ActivityNotFoundException e) {
                picked = null;
                return false;
            }
            return true;
        }
    }

    public class Bridge {
        /** Đổi màu thanh trạng thái theo nền sáng hoặc tối đang chọn trong app. */
        @JavascriptInterface
        public void setDark(final boolean dark) {
            runOnUiThread(new Runnable() {
                @Override
                @SuppressWarnings("deprecation")
                public void run() {
                    int c = dark ? 0xFF07332E : 0xFFCDEEDD;
                    web.setBackgroundColor(c);
                    getWindow().setStatusBarColor(c);
                    getWindow().setNavigationBarColor(dark ? 0xFF062823 : 0xFFBFE8DC);
                    getWindow().getDecorView().setSystemUiVisibility(dark ? 0
                            : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
                }
            });
        }

        @JavascriptInterface
        public void saveFile(final String name, final String type, final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    pendingText = text;
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(type).putExtra(Intent.EXTRA_TITLE, name);
                    try {
                        startActivityForResult(i, SAVE);
                    } catch (ActivityNotFoundException e) {
                        saved("error");
                    }
                }
            });
        }
    }

    private void saved(String result) {
        pendingText = null;
        web.evaluateJavascript("window.__fileSaved('" + result + "')", null);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == PICK && picked != null) {
            picked.onReceiveValue(uri == null ? null : new Uri[] {uri});
            picked = null;
        } else if (request == SAVE) {
            if (uri == null || pendingText == null) {
                saved(uri == null ? "cancel" : "error");
                return;
            }
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException();
                out.write(pendingText.getBytes(StandardCharsets.UTF_8));
            } catch (IOException | SecurityException e) {
                saved("error");
                return;
            }
            saved("ok");
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.__back ? window.__back() : false", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) moveTaskToBack(true);
            }
        });
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
