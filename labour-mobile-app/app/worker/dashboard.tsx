import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { logout } from "../../services/api";
import { COLORS } from "../../theme/colors";

export default function WorkerDashboard() {
  const router = useRouter();

  async function handleLogout() {
    try {
      await logout();
    } finally {
      router.replace("/auth/login");
    }
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Worker Portal</Text>
        <Text style={styles.subtitle}>Welcome back to BuildEx</Text>
      </View>

      <View style={styles.menuGrid}>
        <MenuButton 
            title="My Attendance" 
            subtitle="Check your daily logs"
            icon="📅"
            onPress={() => router.push("/worker/attendance")} 
        />
        <MenuButton 
            title="Salary & Pay" 
            subtitle="View earnings and history"
            icon="💰"
            onPress={() => router.push("/worker/salary")} 
        />
        <MenuButton 
            title="AI Assistant" 
            subtitle="Ask questions using voice or text"
            icon="🤖"
            onPress={() => router.push("/ai-assistant")} 
        />
        <MenuButton 
            title="My Profile" 
            subtitle="View your information"
            icon="👤"
            onPress={() => router.push("/worker/profile")} 
        />
      </View>

      <TouchableOpacity
        style={styles.logoutBtn}
        onPress={handleLogout}
      >
        <Text style={styles.logoutText}>Log Out Account</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function MenuButton({ title, subtitle, icon, onPress }: { title: string, subtitle: string, icon: string, onPress: () => void }) {
    return (
        <TouchableOpacity style={styles.menuBtn} onPress={onPress}>
            <View style={styles.menuIconContainer}>
                <Text style={styles.menuIcon}>{icon}</Text>
            </View>
            <View>
                <Text style={styles.menuTitle}>{title}</Text>
                <Text style={styles.menuSubtitle}>{subtitle}</Text>
            </View>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
  container: { 
      flex: 1, 
      backgroundColor: COLORS.background,
      padding: 20,
      paddingTop: 60,
  },
  header: {
      marginBottom: 30,
  },
  title: { 
      fontSize: 28, 
      fontWeight: "bold", 
      color: COLORS.text 
  },
  subtitle: {
      fontSize: 16,
      color: COLORS.subText,
      marginTop: 4,
  },
  menuGrid: {
      gap: 15,
  },
  menuBtn: {
      backgroundColor: COLORS.card,
      padding: 20,
      borderRadius: 20,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: "#334155",
  },
  menuIconContainer: {
      width: 50,
      height: 50,
      borderRadius: 15,
      backgroundColor: "#0F172A",
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 15,
  },
  menuIcon: {
      fontSize: 24,
  },
  menuTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      color: COLORS.text,
  },
  menuSubtitle: {
      fontSize: 13,
      color: COLORS.subText,
      marginTop: 2,
  },
  logoutBtn: {
    marginTop: 40,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    padding: 18,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    marginBottom: 40,
  },
  logoutText: {
    color: COLORS.danger,
    fontWeight: "bold",
    textAlign: "center",
    fontSize: 16,
  },
});