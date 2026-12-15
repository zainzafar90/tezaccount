import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';

const INTER = { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold };

/* Load failure falls back to system font */
export function useInterFonts(): boolean {
  const [loaded, error] = useFonts(INTER);

  return loaded || error !== null;
}
