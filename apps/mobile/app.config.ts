import type { ExpoConfig } from 'expo/config';

const EAS_PROJECT_ID = '6b6912f0-cef0-47a3-b8c8-0337e9c478f7';
const commitSha = (process.env.EAS_BUILD_GIT_COMMIT_HASH ?? process.env.EXPO_PUBLIC_COMMIT_SHA ?? '').slice(0, 8);

const config: ExpoConfig = {
  name: 'TezAccount',
  slug: 'tezaccount',
  owner: 'zainzafar90',
  scheme: 'tezaccount',
  version: '0.1.4',
  runtimeVersion: { policy: 'appVersion' },
  updates: {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
  },
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: 'com.tezaccount.app',
    supportsTablet: false,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: 'com.tezaccount.app',
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#09090b' },
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 120, backgroundColor: '#fafafa' }],
    ['expo-camera', { cameraPermission: 'Scan product barcodes at the counter.', recordAudioAndroid: false }],
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
    webUrl: process.env.EXPO_PUBLIC_WEB_URL ?? '',
    buildId: process.env.EAS_BUILD_ID ?? '',
    commitSha,
    eas: { projectId: EAS_PROJECT_ID },
  },
};

export default config;
