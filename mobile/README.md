# consumed mobile & home-screen widgets (M9)

This folder wraps the `consumed` web app in a small Expo shell and includes native home-screen widget implementations for iOS and Android.

The app on your phone, without a computer: see [docs/PHONE.md](../docs/PHONE.md).

## Running in Expo Go from your computer (for testing changes)

1. Build and serve the web app on your computer:
   ```bash
   npm run build
   npm run preview -- --port 4174
   ```
2. Set `expo.extra.webUrl` in `mobile/app.json` to your computer's LAN address (or your hosted HTTPS URL).
3. Start Expo:
   ```bash
   cd mobile
   npm start
   ```
4. Scan the QR code with Expo Go on your phone.

## How the widget data bridge works

Whenever your library loads or changes inside the mobile WebView, `consumed` posts a compact JSON snapshot (`consumed:widget`) to `mobile/App.tsx`:

- `monthLabel`, `monthCount`, `yearCount`, `summary` ("December: 4 items")
- `inProgress`: up to 3 items you're reading or watching now
- `latestFinished`: your most recently finished item

Tapping `+ Add` on a widget opens `consumed://add`, which routes the WebView directly to the Add form.

## Building native home-screen widgets

Expo Go cannot run native home-screen widgets. To install the widget on your phone, generate the native projects (`npx expo prebuild`) or use EAS cloud builds (`eas build`):

- **iOS (`widgets/ios/ConsumedWidget.swift`):** SwiftUI + WidgetKit supporting Small and Medium sizes. Reads the JSON snapshot from App Group `group.com.consumed.app` (`UserDefaults`, key `consumed.widget.snapshot`). Needs an Apple Developer account and either Xcode on a Mac or EAS Build.
- **Android (`widgets/android/`):** Kotlin `AppWidgetProvider` (`ConsumedWidgetProvider.kt`) with layout `res/layout/consumed_widget.xml` and metadata `res/xml/consumed_widget_info.xml`. Reads from `SharedPreferences("consumed_widget")`, key `snapshot`. Can be built locally with Android Studio or with EAS Build.
