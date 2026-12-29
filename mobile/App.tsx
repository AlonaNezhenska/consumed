import { useEffect, useRef, useState, type ComponentType, type Ref } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  WebView as RNWebView,
  type WebViewMessageEvent,
  type WebViewNavigation,
  type WebViewProps,
} from 'react-native-webview';
import Constants from 'expo-constants';
import { parseWidgetMessage, resolveWidgetLink, type WidgetSnapshot } from './widgetSnapshot';

/**
 * consumed on the phone: the web app, full screen.
 * The address comes from app.json → expo.extra.webUrl: the hosted site, so it
 * works anywhere, without a computer. Your library is kept with your account.
 */
const WEB_URL: string = Constants.expoConfig?.extra?.webUrl as string;
const ORIGIN = new URL(WEB_URL).origin;
// Where a sign-in link sends you back to: this app (exp://…/--/ in Expo Go, consumed:// once installed).
const RETURN_URL = `${Constants.linkingUri ?? 'consumed://'}auth`;
const TELL_WEB = `window.consumedReturnUrl = ${JSON.stringify(RETURN_URL)}; true;`;

/** A sign-in link coming back to the app: hand its one-time code to the web app, which finishes signing in. */
function signInTarget(url: string | null): string | null {
  if (!url || !/(^consumed:\/\/auth|\/--\/auth)\b/.test(url)) return null;
  const code = /[?&]code=([\w-]{8,200})/.exec(url)?.[1];
  return code ? `${WEB_URL.replace(/\/$/, '')}/?code=${code}` : WEB_URL;
}

// react-native-webview's class typings don't match React 19.3's yet; the component itself works.
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<RNWebView> }>;

export default function App() {
  const web = useRef<RNWebView>(null);
  const [uri, setUri] = useState(WEB_URL);
  const [failed, setFailed] = useState(false);
  const [widget, setWidget] = useState<WidgetSnapshot | null>(null);

  // Open deep links from home-screen widgets (consumed://add, consumed://item/<id>).
  useEffect(() => {
    const openLink = (url: string | null | undefined) => {
      const target = signInTarget(url ?? null) ?? resolveWidgetLink(url ?? null, WEB_URL);
      if (target) setUri(target);
    };
    void Linking.getInitialURL().then(openLink);
    const sub = Linking.addEventListener('url', ({ url }) => openLink(url));
    return () => sub.remove();
  }, []);

  // Stay inside consumed; anything else (Open Library, ollama.com…) opens in the browser.
  const onNavigate = (req: WebViewNavigation) => {
    if (req.url.startsWith(ORIGIN) || req.url.startsWith('blob:') || req.url.startsWith('data:') || req.url === 'about:blank') return true;
    void Linking.openURL(req.url);
    return false;
  };

  // Receive widget snapshots posted by the web app. Only accept messages from our own origin.
  const onMessage = (event: WebViewMessageEvent) => {
    if (!event.nativeEvent.url.startsWith(ORIGIN)) return;
    const snap = parseWidgetMessage(event.nativeEvent.data);
    if (snap) setWidget(snap);
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        {failed ? (
          <View style={styles.offline}>
            <Text style={styles.title}>Can't reach consumed</Text>
            <Text style={styles.body}>
              Check your internet connection. Your library is safe: it’s saved with your account.
            </Text>
            {widget && (
              <View style={styles.widgetCard}>
                <Text style={styles.widgetSummary}>{widget.summary}</Text>
                {widget.inProgress[0] && (
                  <Text style={styles.widgetCurrent}>
                    {widget.inProgress[0].icon} {widget.inProgress[0].title}
                  </Text>
                )}
              </View>
            )}
            <Text style={styles.small}>{WEB_URL}</Text>
            <Pressable
              accessibilityRole="button"
              style={styles.button}
              onPress={() => {
                setFailed(false);
                web.current?.reload();
              }}
            >
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <WebView
            ref={web}
            source={{ uri }}
            originWhitelist={['http://*', 'https://*', 'blob:*', 'data:*', 'about:*']}
            onShouldStartLoadWithRequest={onNavigate}
            onMessage={onMessage}
            injectedJavaScriptBeforeContentLoaded={TELL_WEB}
            onError={() => setFailed(true)}
            // iPhones close a page left in the background for long; without this it comes back blank.
            onContentProcessDidTerminate={() => web.current?.reload()}
            onHttpError={(e) => e.nativeEvent.statusCode >= 500 && setFailed(true)}
            javaScriptEnabled
            domStorageEnabled
            allowsBackForwardNavigationGestures
            setSupportMultipleWindows={false}
            style={styles.page}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f6f1e7' },
  offline: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  title: { fontSize: 22, fontWeight: '700', color: '#2b2620' },
  body: { fontSize: 16, lineHeight: 22, textAlign: 'center', color: '#4a4237' },
  widgetCard: { width: '100%', padding: 16, borderRadius: 14, backgroundColor: '#efe7d8', gap: 4 },
  widgetSummary: { fontSize: 15, fontWeight: '700', color: '#8a4b26' },
  widgetCurrent: { fontSize: 15, color: '#2b2620' },
  small: { fontSize: 13, color: '#6b6153' },
  button: { marginTop: 8, minHeight: 48, paddingHorizontal: 24, borderRadius: 999, backgroundColor: '#8a4b26', justifyContent: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
