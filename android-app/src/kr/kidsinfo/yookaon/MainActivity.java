package kr.kidsinfo.yookaon;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.MotionEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;

/**
 * 오늘 뭐하고 놀지? (https://kids-info-kr.github.io/) 안드로이드 WebView 래퍼.
 * 같은 도메인은 앱 안에서, 외부 도메인·외부 앱 스킴(tel:, intent://, nmap:// 등)은
 * 기본 브라우저/해당 앱으로 넘긴다.
 */
public class MainActivity extends Activity {

    private static final String HOME_HOST = "kids-info-kr.github.io";
    private static final String HOME_URL = "https://kids-info-kr.github.io/";
    private static final int CREAM_TOP = 0xFFFFF9F0;
    private static final int REQ_LOCATION_PERM = 1001;

    private WebView webView;
    private ProgressBar topProgress;
    private View offlineView;
    private TextView pullHint;

    private boolean showingOffline = false;
    private String lastUrl = HOME_URL;
    private GeolocationPermissions.Callback pendingGeoCallback = null;
    private String pendingGeoOrigin = null;

    private float pullStartY = 0f;
    private boolean pulling = false;
    private boolean pullTriggered = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        configureBars();

        webView = findViewById(R.id.webview);
        topProgress = findViewById(R.id.top_progress);
        offlineView = findViewById(R.id.offline_view);
        pullHint = findViewById(R.id.pull_hint);

        configWebView();
        setupPullToRefresh();

        findViewById(R.id.retry_button).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                retry();
            }
        });

        if (savedInstanceState != null) {
            if (webView.restoreState(savedInstanceState) != null) {
                String restored = webView.getUrl();
                if (restored != null) {
                    lastUrl = restored;
                }
                return;
            }
        }
        webView.loadUrl(HOME_URL);
    }

    private void configureBars() {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= 29) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            window.setStatusBarColor(CREAM_TOP);
            window.setNavigationBarColor(CREAM_TOP);
            if (window.getInsetsController() != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                window.getInsetsController().setSystemBarsAppearance(mask, mask);
            }
        } else {
            window.setStatusBarColor(CREAM_TOP);
            int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 27) {
                // 27 미만에는 밝은 내비게이션바 아이콘이 없어 어두운 바로 유지한다.
                window.setNavigationBarColor(CREAM_TOP);
                flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            window.getDecorView().setSystemUiVisibility(flags);
        }
    }

    private void configWebView() {
        webView.setBackgroundColor(CREAM_TOP);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(true);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= 26) {
            s.setSafeBrowsingEnabled(true);
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, false);

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 100) {
                    topProgress.setVisibility(View.GONE);
                } else {
                    topProgress.setVisibility(View.VISIBLE);
                    topProgress.setProgress(newProgress);
                }
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (origin == null) {
                    callback.invoke(null, false, false);
                    return;
                }
                Uri uri = Uri.parse(origin);
                String host = uri.getHost();
                if (host == null || !host.equalsIgnoreCase(HOME_HOST)) {
                    callback.invoke(origin, false, false);
                    return;
                }
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, false);
                    return;
                }
                if (pendingGeoCallback != null) {
                    pendingGeoCallback.invoke(pendingGeoOrigin, false, false);
                }
                pendingGeoOrigin = origin;
                pendingGeoCallback = callback;
                requestPermissions(new String[]{
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                }, REQ_LOCATION_PERM);
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) {
                    return false;
                }
                return handleUrl(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url == null) {
                    return false;
                }
                return handleUrl(Uri.parse(url));
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (url != null && url.startsWith("http")) {
                    lastUrl = url;
                }
                topProgress.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                topProgress.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    showOffline();
                }
            }
        });
    }

    /** 같은 호스트면 앱 안에서 열고(false), 아니면 외부로 넘긴다(true). */
    private boolean handleUrl(Uri uri) {
        if (uri == null) {
            return false;
        }
        String scheme = uri.getScheme();
        if (scheme == null) {
            return false;
        }
        scheme = scheme.toLowerCase(Locale.ROOT);
        String host = uri.getHost();

        if (scheme.equals("http") || scheme.equals("https")) {
            if (host != null && host.equalsIgnoreCase(HOME_HOST)) {
                if (scheme.equals("http")) {
                    // HTTPS 전용(usesCleartextTraffic=false)이므로 같은 도메인은 https로 올린다.
                    webView.loadUrl(uri.buildUpon().scheme("https").build().toString());
                    return true;
                }
                hideOffline();
                return false;
            }
            openExternally(uri);
            return true;
        }

        // 웹뷰 내부용 스킴은 그대로 웹뷰에 맡긴다.
        if (scheme.equals("javascript") || scheme.equals("data") || scheme.equals("blob") || scheme.equals("about")) {
            return false;
        }

        // tel:, mailto:, sms:, intent://, nmap://, kakaomap://, market:// 등은 외부 앱으로.
        openExternally(uri);
        return true;
    }

    private void openExternally(Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        try {
            if (scheme.equals("intent")) {
                Intent parsed = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                parsed.addCategory(Intent.CATEGORY_BROWSABLE);
                parsed.setComponent(null);
                parsed.setSelector(null);
                try {
                    startActivity(parsed);
                    return;
                } catch (ActivityNotFoundException missingApp) {
                    String fallback = parsed.getStringExtra("browser_fallback_url");
                    if (fallback != null && !fallback.isEmpty()) {
                        Intent fallbackIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(fallback));
                        fallbackIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                        startActivity(fallbackIntent);
                        return;
                    }
                    throw missingApp;
                }
            }

            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.external_no_app, Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, R.string.external_no_app, Toast.LENGTH_SHORT).show();
        }
    }

    private void showOffline() {
        showingOffline = true;
        topProgress.setVisibility(View.GONE);
        offlineView.setVisibility(View.VISIBLE);
    }

    private void hideOffline() {
        if (showingOffline) {
            showingOffline = false;
            offlineView.setVisibility(View.GONE);
        }
    }

    private void retry() {
        if (!isOnline()) {
            Toast.makeText(this, R.string.offline_toast, Toast.LENGTH_SHORT).show();
            return;
        }
        hideOffline();
        String target = (lastUrl != null && lastUrl.startsWith("http")) ? lastUrl : HOME_URL;
        webView.loadUrl(target);
    }

    private boolean isOnline() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm == null) {
            return true;
        }
        Network network = cm.getActiveNetwork();
        if (network == null) {
            return false;
        }
        NetworkCapabilities caps = cm.getNetworkCapabilities(network);
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void setupPullToRefresh() {
        final float density = getResources().getDisplayMetrics().density;
        final float triggerDistance = 76f * density;
        final float hintDistance = 40f * density;

        webView.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        pullStartY = event.getY();
                        pulling = true;
                        pullTriggered = false;
                        break;
                    case MotionEvent.ACTION_MOVE:
                        if (pulling) {
                            float dy = event.getY() - pullStartY;
                            boolean atTop = !webView.canScrollVertically(-1);
                            if (atTop && dy > hintDistance) {
                                pullHint.setVisibility(View.VISIBLE);
                                pullTriggered = dy > triggerDistance;
                            } else {
                                pullHint.setVisibility(View.GONE);
                                pullTriggered = false;
                            }
                        }
                        break;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        boolean doReload = pullTriggered && event.getActionMasked() == MotionEvent.ACTION_UP;
                        pulling = false;
                        pullTriggered = false;
                        pullHint.setVisibility(View.GONE);
                        if (doReload) {
                            hideOffline();
                            webView.reload();
                        }
                        break;
                    default:
                        break;
                }
                return false;
            }
        });
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_LOCATION_PERM && pendingGeoCallback != null) {
            boolean granted = false;
            if (grantResults != null) {
                for (int r : grantResults) {
                    if (r == PackageManager.PERMISSION_GRANTED) {
                        granted = true;
                        break;
                    }
                }
            }
            GeolocationPermissions.Callback cb = pendingGeoCallback;
            String origin = pendingGeoOrigin;
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
            cb.invoke(origin, granted, false);
        }
    }

    @Override
    public void onBackPressed() {
        if (showingOffline) {
            if (webView.canGoBack()) {
                hideOffline();
                webView.goBack();
                return;
            }
            super.onBackPressed();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
