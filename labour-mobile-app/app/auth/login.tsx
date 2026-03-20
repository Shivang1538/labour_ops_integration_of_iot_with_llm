import { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { login, getBaseUrl, setCustomBaseUrl } from "../../services/api";
import { COLORS } from "../../theme/colors";
import { Ionicons } from "@expo/vector-icons";

export default function Login() {
  const router = useRouter();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Server Settings State
  const [showSettings, setShowSettings] = useState(false);
  const [tempIp, setTempIp] = useState(getBaseUrl());

  useEffect(() => {
    setTempIp(getBaseUrl());
  }, []);

  const saveSettings = async () => {
    try {
        await setCustomBaseUrl(tempIp);
        setShowSettings(false);
        Alert.alert("Success", "Server IP updated successfully.");
    } catch (e) {
        Alert.alert("Error", "Failed to save settings.");
    }
  };

  async function handleLogin() {
    if (!username || !password) {
        setError("Please enter both username and password");
        return;
    }
    
    setError("");
    setLoading(true);

    try {
      const data = await login(username.trim(), password.trim());

      if (data.user.role === "admin") {
        router.replace("/admin/dashboard");
      } else {
        router.replace("/worker/dashboard");
      }
    } catch (err: any) {
      setError(err.message || "Invalid credentials or Server Unreachable");
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={styles.container}
    >
      <View style={styles.blurTop} />
      <View style={styles.blurBottom} />
      
      {/* Settings Gear */}
      <TouchableOpacity 
        style={styles.settingsBtn} 
        onPress={() => {
            setTempIp(getBaseUrl());
            setShowSettings(true);
        }}
      >
        <Ionicons name="settings-sharp" size={24} color="rgba(255,255,255,0.6)" />
      </TouchableOpacity>
      
      <View style={styles.content}>
        <View style={styles.logoContainer}>
            <View style={styles.logoCircle}>
                <Text style={styles.logoEmoji}>🏗️</Text>
            </View>
            <Text style={styles.title}>BuildEx</Text>
            <Text style={styles.subtitle}>Labour Intelligence System</Text>
        </View>

        <View style={styles.form}>
            <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Username</Text>
                <TextInput
                  placeholder="Enter your username"
                  placeholderTextColor={COLORS.subText}
                  autoCapitalize="none"
                  value={username}
                  onChangeText={setUsername}
                  style={styles.input}
                />
            </View>

            <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Password</Text>
                <TextInput
                  placeholder="Enter your password"
                  placeholderTextColor={COLORS.subText}
                  secureTextEntry
                  value={password}
                  onChangeText={setPassword}
                  style={styles.input}
                />
            </View>

            {error ? <View style={styles.errorContainer}><Text style={styles.error}>{error}</Text></View> : null}

            <TouchableOpacity
              style={[styles.button, loading && { opacity: 0.8 }]}
              onPress={handleLogin}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>SIGN IN</Text>
              )}
            </TouchableOpacity>
        </View>

        <View style={styles.footer}>
            <Text style={styles.footerText}>Secure biometric & face verification enabled</Text>
        </View>
      </View>

      {/* Settings Modal */}
      <Modal visible={showSettings} transparent animationType="slide">
          <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                  <Text style={styles.modalTitle}>Server Settings</Text>
                  <View style={styles.modalForm}>
                    <Text style={styles.modalLabel}>Backend IP / Domain</Text>
                    <TextInput 
                        style={styles.modalInput}
                        value={tempIp}
                        onChangeText={setTempIp}
                        placeholder="e.g. 192.168.1.10"
                        placeholderTextColor={COLORS.subText}
                        autoCapitalize="none"
                    />
                    <Text style={styles.modalHint}>Active: {getBaseUrl()}</Text>

                    <View style={styles.modalButtons}>
                        <TouchableOpacity 
                            style={styles.cancelBtn} 
                            onPress={() => setShowSettings(false)}
                        >
                            <Text style={styles.cancelText}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity 
                            style={styles.saveBtn} 
                            onPress={saveSettings}
                        >
                            <Text style={styles.saveText}>Save IP</Text>
                        </TouchableOpacity>
                    </View>
                  </View>
              </View>
          </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  blurTop: {
      position: 'absolute',
      top: -100,
      right: -100,
      width: 300,
      height: 300,
      borderRadius: 150,
      backgroundColor: COLORS.primary + '15',
  },
  blurBottom: {
      position: 'absolute',
      bottom: -150,
      left: -100,
      width: 400,
      height: 400,
      borderRadius: 200,
      backgroundColor: COLORS.accent + '10',
  },
  content: {
      flex: 1,
      padding: 30,
      justifyContent: 'center',
  },
  logoContainer: {
      alignItems: 'center',
      marginBottom: 50,
  },
  logoCircle: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: COLORS.card,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 20,
      borderWidth: 1,
      borderColor: '#334155',
  },
  logoEmoji: {
      fontSize: 40,
  },
  title: {
    fontSize: 36,
    fontWeight: "bold",
    color: '#fff',
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.subText,
    marginTop: 5,
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  form: {
      width: '100%',
  },
  inputGroup: {
      marginBottom: 20,
  },
  inputLabel: {
      color: COLORS.text,
      fontSize: 14,
      fontWeight: '600',
      marginBottom: 8,
      marginLeft: 4,
  },
  input: {
    backgroundColor: COLORS.card,
    padding: 18,
    borderRadius: 16,
    color: COLORS.text,
    borderWidth: 1,
    borderColor: "#334155",
    fontSize: 16,
  },
  button: {
    backgroundColor: COLORS.primary,
    padding: 20,
    borderRadius: 16,
    alignItems: "center",
    marginTop: 15,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  buttonText: {
    color: "#fff",
    fontWeight: "bold",
    fontSize: 16,
    letterSpacing: 1,
  },
  errorContainer: {
      backgroundColor: 'rgba(239, 68, 68, 0.1)',
      padding: 12,
      borderRadius: 12,
      marginBottom: 20,
      borderWidth: 1,
      borderColor: 'rgba(239, 68, 68, 0.2)',
  },
  error: {
    color: COLORS.danger,
    textAlign: "center",
    fontWeight: '500',
  },
  footer: {
      position: 'absolute',
      bottom: 40,
      left: 0,
      right: 0,
      alignItems: 'center',
  },
  footerText: {
      color: COLORS.subText,
      fontSize: 12,
      fontStyle: 'italic',
  },
  settingsBtn: {
      position: 'absolute',
      top: 50,
      right: 30,
      zIndex: 100,
      padding: 10,
  },
  modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.8)',
      justifyContent: 'center',
      padding: 20,
  },
  modalContent: {
      backgroundColor: COLORS.card,
      borderRadius: 24,
      padding: 24,
      borderWidth: 1,
      borderColor: '#334155',
  },
  modalTitle: {
      fontSize: 24,
      fontWeight: 'bold',
      color: '#fff',
      marginBottom: 20,
  },
  modalForm: {
      width: '100%',
  },
  modalLabel: {
      color: COLORS.text,
      fontSize: 14,
      fontWeight: '600',
      marginBottom: 8,
  },
  modalInput: {
      backgroundColor: COLORS.background,
      padding: 16,
      borderRadius: 12,
      color: COLORS.text,
      borderWidth: 1,
      borderColor: '#334155',
      fontSize: 16,
  },
  modalHint: {
      color: COLORS.subText,
      fontSize: 12,
      marginTop: 8,
      fontStyle: 'italic',
  },
  modalButtons: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: 24,
      gap: 12,
  },
  cancelBtn: {
      paddingVertical: 12,
      paddingHorizontal: 20,
  },
  cancelText: {
      color: COLORS.subText,
      fontWeight: '600',
  },
  saveBtn: {
      backgroundColor: COLORS.primary,
      paddingVertical: 12,
      paddingHorizontal: 24,
      borderRadius: 12,
  },
  saveText: {
      color: '#fff',
      fontWeight: 'bold',
  }
});
