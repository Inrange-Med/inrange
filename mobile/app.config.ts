/* The inrange patient app's native configuration (Expo Continuous Native Generation: ios/ and android/
   are generated from this file, never edited by hand). Firebase's own config files are added to the
   build only once they exist (firebase/), so builds keep working before inrange shares the project. */
import { existsSync } from "node:fs";
import type { ConfigContext, ExpoConfig } from "expo/config";

// on EAS these arrive as file environment variables (the repo is public, so they are never committed);
// locally, drop them in firebase/ (gitignored)
const IOS_FIREBASE = process.env.GOOGLE_SERVICE_INFO_PLIST ?? "./firebase/GoogleService-Info.plist";
const ANDROID_FIREBASE = process.env.GOOGLE_SERVICES_JSON ?? "./firebase/google-services.json";
const hasFirebase = existsSync(IOS_FIREBASE) && existsSync(ANDROID_FIREBASE);
const BUNDLE_ID = "com.inrangemed.app";
const SAGE = "#E1E7E3";
// test builds that talk to the local API on the developer's Mac (eas.json profile "local"): plain HTTP to
// 10.0.2.2 is allowed for that variant only; every store build stays HTTPS-only
const isLocal = process.env.APP_VARIANT === "local";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "inrange",
  slug: "inrange",
  owner: process.env.EXPO_OWNER || "arhaan21",
  scheme: "inrange",
  version: "1.0.0",
  orientation: "portrait",
  userInterfaceStyle: "light",
  backgroundColor: SAGE,
  icon: "./assets/images/icon.png",
  // over-the-air updates reach only builds with the same native code (a fingerprint of it), never by app
  // version: an update needing a native module an older build lacks would crash it (found on the emulator,
  // 4 Dec 2026: "Cannot find native module ExpoIntentLauncher")
  runtimeVersion: { policy: "fingerprint" },
  updates: { url: "https://u.expo.dev/e07f4409-3b15-4bd1-a7ce-0fe7f50a30db" },
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: false,
    ...(hasFirebase ? { googleServicesFile: IOS_FIREBASE } : {}),
    // Firebase phone sign-in proves the app with a silent push (APNs key in Firebase), so the patient never
    // sees a reCAPTCHA page; without it Firebase falls back to reCAPTCHA (its URL scheme comes from the auth plugin)
    ...(hasFirebase ? { entitlements: { "aps-environment": "production" } } : {}),
    infoPlist: {
      NSCameraUsageDescription: "inrange uses the camera for your video consultation and to photograph a lab report.",
      NSMicrophoneUsageDescription: "inrange uses the microphone so your doctor can hear you in a video consultation.",
      NSPhotoLibraryUsageDescription: "inrange opens your photos only when you choose a lab report to upload.",
      NSFaceIDUsageDescription: "inrange can use Face ID to lock the app, if you turn it on in Profile.",
      // only standard HTTPS: exempt from export compliance paperwork
      ITSAppUsesNonExemptEncryption: false,
      // the call keeps its sound when the screen locks
      UIBackgroundModes: hasFirebase ? ["audio", "remote-notification"] : ["audio"],
      // Razorpay lists the patient's UPI apps only if iOS lets the app ask whether they are installed
      LSApplicationQueriesSchemes: ["tez", "phonepe", "paytmmp", "gpay", "bhim", "credpay", "upi", "ppe"],
    },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [],
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["CA92.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp", NSPrivacyAccessedAPITypeReasons: ["C617.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime", NSPrivacyAccessedAPITypeReasons: ["35F9.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace", NSPrivacyAccessedAPITypeReasons: ["E174.1"] },
      ],
    },
  },
  android: {
    package: BUNDLE_ID,
    ...(hasFirebase ? { googleServicesFile: ANDROID_FIREBASE } : {}),
    adaptiveIcon: {
      backgroundColor: SAGE,
      foregroundImage: "./assets/images/android-icon-foreground.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    permissions: ["CAMERA", "RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS", "BLUETOOTH_CONNECT", "USE_BIOMETRIC"],
    // Play rejects SMS permissions outside default SMS apps; the OTP is read by the system, never by us
    // READ_MEDIA_IMAGES (expo-screen-capture's screenshot listener, unused) needs a Play photo-permission declaration;
    // SYSTEM_ALERT_WINDOW comes from a call library and is never used (no picture-in-picture or screen share)
    blockedPermissions: [
      "android.permission.READ_SMS",
      "android.permission.RECEIVE_SMS",
      "android.permission.READ_PHONE_STATE",
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.SYSTEM_ALERT_WINDOW",
    ],
    // health data never goes into Google's device backups (the session would not decrypt on a new phone anyway)
    allowBackup: false,
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    "expo-router",
    ["expo-splash-screen", { backgroundColor: SAGE, image: "./assets/images/splash-icon.png", imageWidth: 140 }],
    [
      "expo-font",
      {
        fonts: [
          "./assets/fonts/InrangeText-Regular.ttf",
          "./assets/fonts/InrangeText-SemiBold.ttf",
          "./assets/fonts/InrangeText-Bold.ttf",
        ],
      },
    ],
    "expo-secure-store",
    ["expo-local-authentication", { faceIDPermission: "inrange can use Face ID to lock the app, if you turn it on in Profile." }],
    ["expo-image-picker", { photosPermission: "inrange opens your photos only when you choose a lab report to upload.", cameraPermission: "inrange uses the camera for your video consultation and to photograph a lab report." }],
    "expo-sharing",
    ["expo-camera", { cameraPermission: "inrange uses the camera for your video consultation and to photograph a lab report.", microphonePermission: "inrange uses the microphone so your doctor can hear you in a video consultation.", recordAudioAndroid: true, barcodeScannerEnabled: false }],
    ["expo-calendar", { calendarPermission: "inrange adds your consultation to your calendar when you ask it to.", remindersPermission: false }],
    [
      "expo-build-properties",
      {
        // React Native Firebase needs static frameworks on iOS; 100ms needs iOS 16 (iPhone 8 and newer)
        ios: { deploymentTarget: "16.0", useFrameworks: "static" },
        android: { minSdkVersion: 24, targetSdkVersion: 36, compileSdkVersion: 36, usesCleartextTraffic: isLocal },
      },
    ],
    ...(hasFirebase ? ["@react-native-firebase/app", "@react-native-firebase/auth"] : []),
    // Firebase pods resolve through CocoaPods, never SPM (SPM plus static frameworks fails at pod install)
    "./plugins/withFirebaseNoSPM",
    "@sentry/react-native",
  ],
  extra: {
    hasFirebase,
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL || "https://wcsglsrjixfrobujchen.supabase.co/functions/v1",
    // the Expo project (EAS builds, submissions and over-the-air updates)
    eas: { projectId: process.env.EAS_PROJECT_ID || "e07f4409-3b15-4bd1-a7ce-0fe7f50a30db" },
  },
  experiments: { typedRoutes: false, reactCompiler: true, tsconfigPaths: true },
});
