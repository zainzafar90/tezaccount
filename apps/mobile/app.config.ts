import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'TezAccount',
  slug: 'tezaccount',
  scheme: 'tezaccount',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: 'com.tezaccount.app',
    supportsTablet: false,
  },
  android: {
    package: 'com.tezaccount.app',
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    ['expo-camera', { cameraPermission: 'Scan product barcodes at the counter.', recordAudioAndroid: false }],
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
    webUrl: process.env.EXPO_PUBLIC_WEB_URL ?? '',
  },
};

export default config;
