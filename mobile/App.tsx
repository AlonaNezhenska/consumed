import { useRef, useState, type ComponentType, type Ref } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView as RNWebView, type WebViewNavigation, type WebViewProps } from 'react-native-webview';
import Constants from 'expo-constants';

/**
 * consumed on the phone: the web app, full screen.
 * The address comes from app.json → expo.extra.webUrl. While testing it is
 * your computer on the same Wi-Fi; later it can be the hosted site.
 */
const WEB_URL: string = (Constants.expoConfig?.extra?.webUrl as string) ?? 'http://192.168.0.15:4174';
const ORIGIN = new URL(WEB_URL).origin;

// react-native-webview's class typings don't match React 19.3's yet; the component itself works.
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<RNWebView> }>;

export default function App() {
  const web = useRef<RNWebView>(null);
  const [failed, setFailed] = useState(false);

  // Stay inside consumed; anything else (Open Library, ollama.com…) opens in the browser.
  const onNavigate = (req: WebViewNavigation) => {
    if (req.url.startsWith(ORIGIN) || req.url.startsWith('blob:') || req.url.startsWith('data:') || req.url === 'about:blank') return true;
    void Linking.openURL(req.url);
    return false;
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        {failed ? (
          <View style={styles.offline}>
            <Text style={styles.title}>Can't reach consumed</Text>
            <Text style={styles.body}>
              Make sure your computer is on, the app is running there, and your phone is on the same Wi-Fi.
            </Text>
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
            source={{ uri: WEB_URL }}
            originWhitelist={['http://*', 'https://*', 'blob:*', 'data:*', 'about:*']}
            onShouldStartLoadWithRequest={onNavigate}
            onError={() => setFailed(true)}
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
  small: { fontSize: 13, color: '#6b6153' },
  button: { marginTop: 8, minHeight: 48, paddingHorizontal: 24, borderRadius: 999, backgroundColor: '#8a4b26', justifyContent: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
