package com.nexora.browser;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends Activity {

    private static final String START_URL = "file:///android_asset/start.html";
    private static final String ERROR_URL = "file:///android_asset/error.html";
    private static final String SEARCH_URL = "https://search.brave.com/search?q=";
    private static final int MAX_TABS = 10;

    private final List<Tab> tabs = new ArrayList<>();
    private volatile Set<String> blockedHosts = Collections.emptySet();
    private volatile boolean adblockReady = false;
    private volatile String adblockState = "filter lädt";
    private int activeIndex = -1;

    private LinearLayout tabStrip;
    private HorizontalScrollView tabScroll;
    private FrameLayout contentContainer;
    private EditText omnibox;
    private TextView shieldBtn;
    private TextView statusBar;
    private TextView backBtn;
    private TextView forwardBtn;
    private ProgressBar progress;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private static class Tab {
        WebView webView;
        String title = "Neuer Tab";
        String url = "";
        String errorUrl = "";
        boolean isStart = true;
        final AtomicInteger blocked = new AtomicInteger();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        tabStrip = findViewById(R.id.tab_strip);
        tabScroll = findViewById(R.id.tab_scroll);
        contentContainer = findViewById(R.id.content_container);
        omnibox = findViewById(R.id.omnibox);
        shieldBtn = findViewById(R.id.shield_btn);
        statusBar = findViewById(R.id.status_bar);
        backBtn = findViewById(R.id.back_btn);
        forwardBtn = findViewById(R.id.forward_btn);
        progress = findViewById(R.id.progress);

        findViewById(R.id.new_tab_btn).setOnClickListener(v -> newTab());
        findViewById(R.id.go_btn).setOnClickListener(v -> submitOmnibox());
        backBtn.setOnClickListener(v -> goBack());
        forwardBtn.setOnClickListener(v -> goForward());
        findViewById(R.id.reload_btn).setOnClickListener(v -> reload());
        shieldBtn.setOnClickListener(v -> showShieldDialog());

        omnibox.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_GO
                    || (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER)) {
                submitOmnibox();
                return true;
            }
            return false;
        });

        loadBlocklist();
        newTab();
    }

    private void loadBlocklist() {
        new Thread(() -> {
            Set<String> hosts = new HashSet<>();
            boolean loaded = false;
            try (InputStream in = getAssets().open("blocklist.txt");
                 BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    line = line.trim().toLowerCase(Locale.ROOT);
                    if (!line.isEmpty() && !line.startsWith("#")) {
                        hosts.add(line);
                    }
                }
                loaded = true;
            } catch (Exception ignored) {
                // Without a list the browser still works; the shield stays at zero.
            }
            if (loaded && !hosts.isEmpty()) {
                blockedHosts = Collections.unmodifiableSet(hosts);
                adblockReady = true;
                adblockState = "filter aktiv";
            } else {
                adblockState = "filter fehlt";
            }
            mainHandler.post(this::updateStatus);
        }, "nexora-blocklist").start();
    }

    private Tab addTab() {
        if (tabs.size() >= MAX_TABS) {
            toast("Maximal " + MAX_TABS + " Tabs");
            return null;
        }
        Tab tab = new Tab();
        tab.webView = createWebView(tab);
        tabs.add(tab);
        contentContainer.addView(tab.webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setActiveTab(tabs.size() - 1);
        renderTabs();
        return tab;
    }

    private void newTab() {
        Tab tab = addTab();
        if (tab != null) {
            tab.webView.loadUrl(START_URL);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createWebView(Tab tab) {
        WebView webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0B0908"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new NexoraWebViewClient(tab));
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (tab != activeTab()) {
                    return;
                }
                progress.setProgress(newProgress);
                progress.setVisibility(newProgress >= 100 ? View.INVISIBLE : View.VISIBLE);
            }

            @Override
            public void onReceivedTitle(WebView view, String title) {
                if (!TextUtils.isEmpty(title)) {
                    tab.title = title;
                    renderTabs();
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                Tab created = addTab();
                if (created == null) {
                    return false;
                }
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(created.webView);
                resultMsg.sendToTarget();
                return true;
            }
        });
        return webView;
    }

    private class NexoraWebViewClient extends WebViewClient {
        private final Tab tab;

        NexoraWebViewClient(Tab tab) {
            this.tab = tab;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if (scheme.equals("http") || scheme.equals("https")) {
                return false;
            }
            if (scheme.equals("mailto") || scheme.equals("tel") || scheme.equals("sms")
                    || scheme.equals("geo") || scheme.equals("market")) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    toast("Kein Programm für diesen Link");
                }
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (!adblockReady || request.isForMainFrame()) {
                return null;
            }
            Uri uri = request.getUrl();
            String host = uri.getHost();
            if (host == null || isFirstParty(host, tab.url) || !isBlockedHost(host)) {
                return null;
            }
            tab.blocked.incrementAndGet();
            mainHandler.post(MainActivity.this::updateShield);
            return new WebResourceResponse("text/plain", "utf-8",
                    new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            updateTabFromUrl(tab, url);
            if (tab == activeTab()) {
                progress.setVisibility(View.VISIBLE);
                progress.setProgress(0);
                if (!omnibox.hasFocus()) {
                    omnibox.setText(tab.isStart ? "" : tab.url);
                }
                updateNavButtons();
            }
            renderTabs();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            updateTabFromUrl(tab, url);
            if (tab == activeTab()) {
                progress.setVisibility(View.INVISIBLE);
                if (!omnibox.hasFocus()) {
                    omnibox.setText(tab.isStart ? "" : tab.url);
                }
                updateNavButtons();
                updateStatus();
            }
            renderTabs();
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            if (tab == activeTab()) {
                updateNavButtons();
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) {
                return;
            }
            String failedUrl = request.getUrl().toString();
            if (failedUrl.startsWith(ERROR_URL)) {
                return;
            }
            String description = error.getDescription() == null
                    ? "Unbekannter Fehler"
                    : error.getDescription().toString();
            tab.errorUrl = failedUrl;
            if (tab == activeTab()) {
                progress.setVisibility(View.INVISIBLE);
                updateNavButtons();
            }
            view.loadUrl(ERROR_URL + "?url=" + Uri.encode(failedUrl) + "&desc=" + Uri.encode(description));
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            mainHandler.post(() -> {
                int index = tabs.indexOf(tab);
                if (index < 0) {
                    return;
                }
                tabs.remove(index);
                contentContainer.removeView(tab.webView);
                tab.webView.destroy();
                if (tabs.isEmpty()) {
                    activeIndex = -1;
                    newTab();
                } else {
                    if (index < activeIndex) {
                        activeIndex--;
                    }
                    if (activeIndex >= tabs.size()) {
                        activeIndex = tabs.size() - 1;
                    }
                    setActiveTab(activeIndex);
                }
                toast("WebView neu gestartet");
            });
            return true;
        }
    }

    private void updateTabFromUrl(Tab tab, String url) {
        boolean isErrorPage = url != null && url.startsWith(ERROR_URL);
        if (isErrorPage && !TextUtils.isEmpty(tab.errorUrl)) {
            tab.url = tab.errorUrl;
            tab.isStart = false;
            tab.title = "Seite nicht erreichbar";
            return;
        }
        tab.url = url == null ? "" : url;
        tab.isStart = tab.url.startsWith(START_URL);
        tab.errorUrl = "";
        if (tab.isStart) {
            tab.title = "Neuer Tab";
        }
    }

    private boolean isFirstParty(String host, String pageUrl) {
        if (pageUrl == null || pageUrl.isEmpty()) {
            return false;
        }
        String pageHost;
        try {
            pageHost = Uri.parse(pageUrl).getHost();
        } catch (Exception e) {
            return false;
        }
        if (pageHost == null) {
            return false;
        }
        return baseDomain(host).equals(baseDomain(pageHost));
    }

    private String baseDomain(String host) {
        String[] parts = host.toLowerCase(Locale.ROOT).split("\\.");
        if (parts.length <= 2) {
            return host.toLowerCase(Locale.ROOT);
        }
        return parts[parts.length - 2] + "." + parts[parts.length - 1];
    }

    private boolean isBlockedHost(String host) {
        String current = host.toLowerCase(Locale.ROOT);
        while (true) {
            if (blockedHosts.contains(current)) {
                return true;
            }
            int dot = current.indexOf('.');
            if (dot < 0) {
                return false;
            }
            current = current.substring(dot + 1);
        }
    }

    private void setActiveTab(int index) {
        if (index < 0 || index >= tabs.size()) {
            return;
        }
        activeIndex = index;
        for (int i = 0; i < tabs.size(); i++) {
            tabs.get(i).webView.setVisibility(i == index ? View.VISIBLE : View.GONE);
        }
        Tab tab = tabs.get(index);
        if (!omnibox.hasFocus()) {
            omnibox.setText(tab.isStart ? "" : tab.url);
        }
        updateNavButtons();
        updateShield();
        updateStatus();
        renderTabs();
        tab.webView.requestFocus();
    }

    private Tab activeTab() {
        if (activeIndex < 0 || activeIndex >= tabs.size()) {
            return null;
        }
        return tabs.get(activeIndex);
    }

    private void closeTab(int index) {
        if (index < 0 || index >= tabs.size()) {
            return;
        }
        Tab tab = tabs.remove(index);
        contentContainer.removeView(tab.webView);
        tab.webView.stopLoading();
        tab.webView.loadUrl("about:blank");
        tab.webView.destroy();

        if (tabs.isEmpty()) {
            activeIndex = -1;
            newTab();
            return;
        }
        if (index < activeIndex) {
            activeIndex -= 1;
        }
        if (activeIndex >= tabs.size()) {
            activeIndex = tabs.size() - 1;
        }
        setActiveTab(activeIndex);
    }

    private void renderTabs() {
        tabStrip.removeAllViews();
        for (int i = 0; i < tabs.size(); i++) {
            final int index = i;
            Tab tab = tabs.get(i);

            LinearLayout chip = new LinearLayout(this);
            chip.setOrientation(LinearLayout.HORIZONTAL);
            chip.setGravity(Gravity.CENTER_VERTICAL);
            chip.setPadding(dp(8), 0, dp(4), 0);
            LinearLayout.LayoutParams chipParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, dp(28));
            chipParams.setMargins(dp(2), 0, dp(2), 0);
            chip.setLayoutParams(chipParams);
            chip.setBackgroundResource(i == activeIndex ? R.drawable.bg_tab_active : R.drawable.bg_tab);

            TextView title = new TextView(this);
            title.setText(tab.isStart ? "Neuer Tab" : (TextUtils.isEmpty(tab.title) ? "Tab" : tab.title));
            title.setTextSize(10);
            title.setTextColor(getColor(i == activeIndex ? R.color.text : R.color.dim));
            title.setTypeface(Typeface.MONOSPACE);
            title.setSingleLine(true);
            title.setEllipsize(TextUtils.TruncateAt.END);
            title.setMaxWidth(dp(120));
            chip.addView(title);

            TextView close = new TextView(this);
            close.setText("×");
            close.setTextSize(14);
            close.setTextColor(getColor(R.color.faint));
            close.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(dp(22), dp(22));
            closeParams.setMarginStart(dp(4));
            close.setLayoutParams(closeParams);
            close.setOnClickListener(v -> closeTab(index));
            chip.addView(close);

            chip.setOnClickListener(v -> setActiveTab(index));
            tabStrip.addView(chip);
        }
        tabScroll.post(() -> {
            View active = tabStrip.getChildAt(activeIndex);
            if (active != null) {
                tabScroll.smoothScrollTo(Math.max(0, active.getLeft() - dp(8)), 0);
            }
        });
    }

    private void submitOmnibox() {
        String input = omnibox.getText().toString().trim();
        if (input.isEmpty()) {
            return;
        }
        Tab tab = activeTab();
        if (tab == null) {
            return;
        }
        tab.webView.loadUrl(normalizeInput(input));
        omnibox.clearFocus();
        hideKeyboard();
        tab.webView.requestFocus();
    }

    private String normalizeInput(String raw) {
        String text = raw.trim();
        if (text.matches("(?i)^https?://.*")) {
            return text;
        }
        if (text.matches("(?i)^localhost(:\\d+)?([/?#].*)?$")) {
            return "http://" + text;
        }
        if (text.matches("^\\d{1,3}(\\.\\d{1,3}){3}(:\\d+)?([/?#].*)?$")) {
            return "http://" + text;
        }
        if (!text.contains(" ")
                && text.matches("(?i)^[\\w-]+(\\.[\\w-]+)*\\.[a-z]{2,}(:\\d+)?([/?#].*)?$")) {
            return "https://" + text;
        }
        try {
            return SEARCH_URL + URLEncoder.encode(text, "UTF-8");
        } catch (Exception e) {
            return SEARCH_URL + text;
        }
    }

    private void goBack() {
        Tab tab = activeTab();
        if (tab != null && tab.webView.canGoBack()) {
            tab.webView.goBack();
        }
    }

    private void goForward() {
        Tab tab = activeTab();
        if (tab != null && tab.webView.canGoForward()) {
            tab.webView.goForward();
        }
    }

    private void reload() {
        Tab tab = activeTab();
        if (tab != null) {
            tab.webView.reload();
        }
    }

    private void updateNavButtons() {
        Tab tab = activeTab();
        boolean canBack = tab != null && tab.webView.canGoBack();
        boolean canForward = tab != null && tab.webView.canGoForward();
        backBtn.setEnabled(canBack);
        forwardBtn.setEnabled(canForward);
        backBtn.setAlpha(canBack ? 1f : 0.3f);
        forwardBtn.setAlpha(canForward ? 1f : 0.3f);
    }

    private void updateShield() {
        Tab tab = activeTab();
        shieldBtn.setText("SCHILD " + (tab == null ? 0 : tab.blocked.get()));
    }

    private void updateStatus() {
        Tab tab = activeTab();
        int index = activeIndex + 1;
        statusBar.setText("kern ok · tab " + index + "/" + tabs.size()
                + " · schild " + (tab == null ? 0 : tab.blocked.get()) + " · " + adblockState);
    }

    private void showShieldDialog() {
        Tab tab = activeTab();
        int count = tab == null ? 0 : tab.blocked.get();
        String message;
        if (adblockReady) {
            message = count + " Werbung & Tracker auf diesem Tab blockiert.\n\n"
                    + "Filter: Brave Specific, Brave Social, EasyList, EasyPrivacy\n\n"
                    + "Die Listen sind in der App gespeichert und funktionieren offline.";
        } else {
            message = "Der Filter wird noch geladen oder konnte nicht geladen werden.";
        }
        new AlertDialog.Builder(this)
                .setTitle(adblockReady ? "SCHUTZSCHILD AKTIV" : "SCHUTZSCHILD")
                .setMessage(message)
                .setPositiveButton("OK", null)
                .show();
    }

    @Override
    public void onBackPressed() {
        Tab tab = activeTab();
        if (tab != null && tab.webView.canGoBack()) {
            tab.webView.goBack();
            return;
        }
        if (tabs.size() > 1) {
            closeTab(activeIndex);
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        for (Tab tab : tabs) {
            contentContainer.removeView(tab.webView);
            tab.webView.destroy();
        }
        tabs.clear();
        super.onDestroy();
    }

    private void hideKeyboard() {
        InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (imm != null) {
            imm.hideSoftInputFromWindow(omnibox.getWindowToken(), 0);
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }
}
