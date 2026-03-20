import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { logout, getCurrentUser } from "../../services/api";
import { useEffect, useState } from "react";
import { COLORS } from "../../theme/colors";

type User = {
  name: string;
  username: string;
  role: string;
};

export default function AdminProfile() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadUser();
  }, []);

  async function loadUser() {
    try {
        const data = await getCurrentUser();
        setUser(data);
    } catch (e) {
        console.error(e);
    } finally {
        setLoading(false);
    }
  }

  async function handleLogout() {
    try {
        await logout();
    } finally {
        router.replace("/auth/login");
    }
  }

  if (loading) {
      return (
          <View style={[styles.container, { justifyContent: 'center' }]}>
              <ActivityIndicator size="large" color={COLORS.primary} />
          </View>
      );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={styles.header}>
        <View style={styles.avatarPlaceholder}>
            <Text style={styles.avatarText}>{user?.name?.charAt(0) || "A"}</Text>
        </View>
        <Text style={styles.userName}>{user?.name}</Text>
        <Text style={styles.userRole}>Administrator</Text>
      </View>

      <View style={styles.infoSection}>
          <Text style={styles.sectionTitle}>Account Information</Text>
          
          <View style={styles.infoCard}>
              <InfoRow label="Full Name" value={user?.name || "N/A"} icon="👤" />
              <View style={styles.divider} />
              <InfoRow label="Username" value={user?.username || "N/A"} icon="🏷️" />
              <View style={styles.divider} />
              <InfoRow label="Access Level" value="Full Admin" icon="🔑" />
          </View>

          <Text style={styles.sectionTitle}>Security & Support</Text>
          
          <View style={styles.infoCard}>
              <TouchableOpacity style={styles.actionRow}>
                  <Text style={styles.actionIcon}>🔒</Text>
                  <Text style={styles.actionText}>Change Password</Text>
                  <Text style={styles.chevron}>›</Text>
              </TouchableOpacity>
              <View style={styles.divider} />
              <TouchableOpacity style={styles.actionRow}>
                  <Text style={styles.actionIcon}>📱</Text>
                  <Text style={styles.actionText}>Device Permissions</Text>
                  <Text style={styles.chevron}>›</Text>
              </TouchableOpacity>
              <View style={styles.divider} />
              <TouchableOpacity style={styles.actionRow}>
                  <Text style={styles.actionIcon}>❓</Text>
                  <Text style={styles.actionText}>Help & Documentation</Text>
                  <Text style={styles.chevron}>›</Text>
              </TouchableOpacity>
          </View>
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutText}>Log Out Session</Text>
      </TouchableOpacity>
      
      <Text style={styles.versionText}>BuildEx v1.0.0 • Production Build</Text>
    </ScrollView>
  );
}

function InfoRow({ label, value, icon }: { label: string, value: string, icon: string }) {
    return (
        <View style={styles.row}>
            <Text style={styles.rowIcon}>{icon}</Text>
            <View>
                <Text style={styles.rowLabel}>{label}</Text>
                <Text style={styles.rowValue}>{value}</Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
      paddingTop: 80,
      paddingBottom: 40,
      alignItems: 'center',
      backgroundColor: COLORS.card,
      borderBottomLeftRadius: 30,
      borderBottomRightRadius: 30,
      borderWidth: 1,
      borderColor: '#334155',
  },
  avatarPlaceholder: {
      width: 100,
      height: 100,
      borderRadius: 50,
      backgroundColor: COLORS.primary + '20',
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 2,
      borderColor: COLORS.primary,
      marginBottom: 15,
  },
  avatarText: {
      fontSize: 40,
      fontWeight: 'bold',
      color: COLORS.primary,
  },
  userName: {
      fontSize: 24,
      fontWeight: 'bold',
      color: COLORS.text,
  },
  userRole: {
      fontSize: 14,
      color: COLORS.subText,
      marginTop: 4,
  },
  infoSection: {
      padding: 20,
  },
  sectionTitle: {
      fontSize: 12,
      fontWeight: 'bold',
      color: COLORS.subText,
      textTransform: 'uppercase',
      letterSpacing: 1,
      marginBottom: 10,
      marginLeft: 5,
      marginTop: 20,
  },
  infoCard: {
      backgroundColor: COLORS.card,
      borderRadius: 20,
      padding: 15,
      borderWidth: 1,
      borderColor: '#334155',
  },
  row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
  },
  rowIcon: {
      fontSize: 20,
      marginRight: 15,
      width: 25,
      textAlign: 'center',
  },
  rowLabel: {
      fontSize: 12,
      color: COLORS.subText,
  },
  rowValue: {
      fontSize: 16,
      fontWeight: 'bold',
      color: COLORS.text,
      marginTop: 2,
  },
  divider: {
      height: 1,
      backgroundColor: '#334155',
      marginVertical: 5,
  },
  actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
  },
  actionIcon: {
      fontSize: 18,
      marginRight: 15,
      width: 25,
      textAlign: 'center',
  },
  actionText: {
      flex: 1,
      fontSize: 15,
      fontWeight: '600',
      color: COLORS.text,
  },
  chevron: {
      color: COLORS.subText,
      fontSize: 20,
  },
  logoutBtn: {
    margin: 20,
    marginTop: 40,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    padding: 18,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    alignItems: "center",
  },
  logoutText: {
    color: COLORS.danger,
    fontWeight: "bold",
    fontSize: 16,
  },
  versionText: {
      textAlign: 'center',
      color: COLORS.subText,
      fontSize: 11,
      marginBottom: 20,
  }
});
