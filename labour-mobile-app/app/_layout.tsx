import { Stack, useRouter, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getCurrentUser } from "../services/api";

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    // Wait for a small tick to ensure router is fully mounted
    const timer = setTimeout(() => setIsReady(true), 100);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isReady) return;

    async function checkAuth() {
      const token = await AsyncStorage.getItem("authToken");

      // Check if the current route is inside the (auth) group
      const inAuthGroup = segments[0] === "auth";
      const isIndex = !segments || (segments as string[]).length === 0;

      if (!token) {
        // Not logged in. If we are nowhere or trying to access protected, send to login
        if (!inAuthGroup) {
          router.replace("/auth/login");
        }
        return;
      }

      try {
        const user = await getCurrentUser();

        // Logged in! 
        // If we are on login screen or the index loader screen, redirect to correct dashboard
        if (inAuthGroup || isIndex) {
            if (user.role === "admin") {
              router.replace("/admin/dashboard");
            } else {
              router.replace("/worker/dashboard");
            }
        }
      } catch {
        // Token invalid/expired
        await AsyncStorage.removeItem("authToken");
        if (!inAuthGroup) {
            router.replace("/auth/login");
        }
      }
    }

    checkAuth();
  }, [isReady, segments]);

  return <Stack screenOptions={{ headerShown: false }} />;
}
