import { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { getAttendance, getWorkers, logout } from "../../services/api";
import { COLORS } from "../../theme/colors";

export default function AdminDashboard() {
  const router = useRouter();
  const [totalWorkers, setTotalWorkers] = useState(0);
  const [todayAttendance, setTodayAttendance] = useState(0);
  const [totalPayroll, setTotalPayroll] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadStats();
  }, []);

  async function loadStats() {
    try {
        const workers = await getWorkers();
        const attendance = await getAttendance();

        setTotalWorkers(workers.length);

        const today = new Date().toISOString().split("T")[0];
        const todayRecords = attendance.filter(
          (r: { date: string }) => r.date === today
        );
        setTodayAttendance(todayRecords.length);

        const totalPay = attendance.reduce(
          (sum: number, r: { payAmount?: number }) => sum + (r.payAmount || 0),
          0
        );
        setTotalPayroll(totalPay);
    } catch (e) {
        console.error(e);
    } finally {
        setLoading(false);
        setRefreshing(false);
    }
  }

  async function handleLogout() {
    try {
      await logout();
    } finally {
      router.replace("/auth/login");
    }
  }

  const onRefresh = () => {
    setRefreshing(true);
    loadStats();
  };

  return (
    <ScrollView 
        style={styles.container} 
        showsVerticalScrollIndicator={false}
        refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />
        }
    >
      <View style={styles.header}>
        <View>
            <Text style={styles.welcomeText}>System Admin</Text>
            <Text style={styles.title}>Dashboard</Text>
        </View>
        <TouchableOpacity style={styles.profileBtn} onPress={() => router.push("/admin/profile")}>
            <Text style={styles.profileEmoji}>⚙️</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.statsGrid}>
        <StatCard 
            label="Workforce" 
            value={totalWorkers} 
            icon="👥" 
            color="#3B82F6" 
            onPress={() => router.push("/admin/workers")} 
        />
        <StatCard 
            label="Present Today" 
            value={todayAttendance} 
            icon="✅" 
            color="#22C55E" 
            onPress={() => router.push("/admin/attendance")} 
        />
        <StatCard 
            label="Total Payroll" 
            value={`₹${totalPayroll.toLocaleString()}`} 
            icon="💰" 
            color="#F59E0B" 
            onPress={() => router.push("/admin/payments")} 
            fullWidth 
        />
      </View>

      <Text style={styles.sectionTitle}>Operations</Text>

      <OperationCard
        title="Live Entry Gate"
        description="Launch face recognition camera at site entrance."
        icon="📸"
        onPress={() => router.push("/admin/entry-gate")}
        accent={COLORS.primary}
      />

      <OperationCard
        title="Workforce Management"
        description="Register new labour and manage existing records."
        icon="🏗️"
        onPress={() => router.push("/admin/workers")}
        accent={COLORS.accent}
      />

      <OperationCard
        title="Attendance Logs"
        description="View, edit or manually add attendance sessions."
        icon="📋"
        onPress={() => router.push("/admin/attendance")}
        accent="#8B5CF6"
      />

      <OperationCard
        title="AI Assistant"
        description="Ask voice or text questions about workforce data."
        icon="🤖"
        onPress={() => router.push("/ai-assistant")}
        accent="#10B981"
      />

      <OperationCard
        title="Payroll & Salary"
        description="Review earnings and process worker payments."
        icon="💵"
        onPress={() => router.push("/admin/payments")}
        accent="#EC4899"
      />

      <TouchableOpacity
        style={styles.logoutBtn}
        onPress={handleLogout}
      >
        <Text style={styles.logoutText}>Sign Out of System</Text>
      </TouchableOpacity>
      
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function StatCard({ label, value, icon, color, onPress, fullWidth }: any) {
  return (
    <TouchableOpacity 
        style={[styles.statCard, fullWidth && { width: '100%' }]} 
        onPress={onPress}
    >
      <View style={[styles.statIconBox, { backgroundColor: color + '20' }]}>
        <Text style={styles.statIcon}>{icon}</Text>
      </View>
      <View>
          <Text style={styles.statLabel}>{label}</Text>
          <Text style={styles.statValue}>{value}</Text>
      </View>
    </TouchableOpacity>
  );
}

function OperationCard({ title, description, icon, onPress, accent }: any) {
    return (
        <TouchableOpacity style={styles.opCard} onPress={onPress}>
            <View style={[styles.opIconBox, { backgroundColor: accent + '15' }]}>
                <Text style={styles.opIcon}>{icon}</Text>
            </View>
            <View style={styles.opContent}>
                <Text style={styles.opTitle}>{title}</Text>
                <Text style={styles.opDescription}>{description}</Text>
            </View>
            <Text style={styles.opChevron}>›</Text>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: 20,
  },
  header: {
      paddingTop: 60,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 30,
  },
  welcomeText: {
      color: COLORS.subText,
      fontSize: 14,
      textTransform: 'uppercase',
      letterSpacing: 1,
  },
  title: {
    fontSize: 32,
    fontWeight: "bold",
    color: COLORS.text,
  },
  profileBtn: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: COLORS.card,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: '#334155',
  },
  profileEmoji: {
      fontSize: 24,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 15,
    marginBottom: 30,
  },
  statCard: {
    backgroundColor: COLORS.card,
    padding: 20,
    borderRadius: 20,
    width: '47.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  statIconBox: {
      width: 44,
      height: 44,
      borderRadius: 12,
      justifyContent: 'center',
      alignItems: 'center',
  },
  statIcon: {
      fontSize: 20,
  },
  statLabel: {
    color: COLORS.subText,
    fontSize: 12,
    fontWeight: '600',
  },
  statValue: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "bold",
    marginTop: 2,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 20,
  },
  opCard: {
      backgroundColor: COLORS.card,
      padding: 16,
      borderRadius: 20,
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 15,
      borderWidth: 1,
      borderColor: '#334155',
  },
  opIconBox: {
      width: 54,
      height: 54,
      borderRadius: 16,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 15,
  },
  opIcon: {
      fontSize: 24,
  },
  opContent: {
      flex: 1,
  },
  opTitle: {
      color: COLORS.text,
      fontSize: 17,
      fontWeight: 'bold',
  },
  opDescription: {
      color: COLORS.subText,
      fontSize: 13,
      marginTop: 2,
  },
  opChevron: {
      color: COLORS.subText,
      fontSize: 24,
      marginLeft: 10,
  },
  logoutBtn: {
    marginTop: 30,
    padding: 18,
    borderRadius: 15,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    alignItems: 'center',
  },
  logoutText: {
    color: COLORS.danger,
    fontWeight: "bold",
    fontSize: 16,
  },
});