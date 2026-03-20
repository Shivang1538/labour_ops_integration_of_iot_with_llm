import { useEffect, useState } from "react";
import { View, Text, StyleSheet, FlatList, ScrollView } from "react-native";
import { getAttendance } from "../../services/api";
import { COLORS } from "../../theme/colors";

type AttendanceRecord = {
  id: string;
  date: string;
  inTime?: string;
  outTime?: string;
  durationMinutes?: number;
  payAmount?: number;
};

export default function WorkerAttendance() {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAttendance().then(data => {
        setRecords(data.sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime()));
        setLoading(false);
    });
  }, []);

  const now = new Date();
  const monthly = records.filter((r) => {
    const d = new Date(r.date);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });

  const uniqueDays = new Set(monthly.map((r) => r.date));
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const attendancePercent = daysInMonth > 0 ? Math.round((uniqueDays.size / daysInMonth) * 100) : 0;
  const totalPay = monthly.reduce((sum, r) => sum + (r.payAmount || 0), 0);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>My Attendance</Text>

      <View style={styles.statsRow}>
          <View style={styles.statCard}>
              <Text style={styles.statLabel}>Current Month</Text>
              <Text style={styles.statValue}>{attendancePercent}%</Text>
              <Text style={styles.statSub}>{uniqueDays.size} / {daysInMonth} Days</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: COLORS.primary + '20', borderColor: COLORS.primary + '40' }]}>
              <Text style={styles.statLabel}>Earnings</Text>
              <Text style={[styles.statValue, { color: COLORS.primary }]}>₹{totalPay}</Text>
              <Text style={styles.statSub}>Current Month</Text>
          </View>
      </View>

      <Text style={styles.sectionTitle}>Daily Logs</Text>
      
      <FlatList
        data={records}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 }}
        renderItem={({ item }) => (
          <View style={styles.logCard}>
            <View style={styles.logHeader}>
                <Text style={styles.logDate}>{new Date(item.date).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}</Text>
                <Text style={styles.logPay}>₹{item.payAmount}</Text>
            </View>
            <View style={styles.logDetails}>
                <View style={styles.logTimeRow}>
                    <Text style={styles.logLabel}>In: </Text>
                    <Text style={styles.logValue}>{item.inTime || '--:--'}</Text>
                </View>
                <View style={styles.logTimeRow}>
                    <Text style={styles.logLabel}>Out: </Text>
                    <Text style={styles.logValue}>{item.outTime || '--:--'}</Text>
                </View>
                <View style={styles.logTimeRow}>
                    <Text style={styles.logLabel}>Work: </Text>
                    <Text style={styles.logValue}>{item.durationMinutes ? `${Math.floor(item.durationMinutes/60)}h ${item.durationMinutes%60}m` : '0m'}</Text>
                </View>
            </View>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { 
      flex: 1, 
      backgroundColor: COLORS.background, 
      padding: 20,
      paddingTop: 50,
  },
  title: { 
      fontSize: 26, 
      fontWeight: "bold", 
      color: COLORS.text,
      marginBottom: 20,
  },
  statsRow: {
      flexDirection: 'row',
      gap: 15,
      marginBottom: 30,
  },
  statCard: {
      flex: 1,
      backgroundColor: COLORS.card,
      padding: 20,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: "#334155",
      alignItems: 'center',
  },
  statLabel: {
      color: COLORS.subText,
      fontSize: 12,
      fontWeight: '600',
  },
  statValue: {
      color: COLORS.text,
      fontSize: 24,
      fontWeight: 'bold',
      marginVertical: 4,
  },
  statSub: {
      color: COLORS.subText,
      fontSize: 11,
  },
  sectionTitle: {
      color: COLORS.text,
      fontSize: 18,
      fontWeight: 'bold',
      marginBottom: 15,
  },
  logCard: {
      backgroundColor: COLORS.card,
      padding: 18,
      borderRadius: 15,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: "#334155",
  },
  logHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: '#334155',
      paddingBottom: 10,
      marginBottom: 10,
  },
  logDate: {
      color: COLORS.text,
      fontSize: 16,
      fontWeight: 'bold',
  },
  logPay: {
      color: COLORS.primary,
      fontSize: 16,
      fontWeight: 'bold',
  },
  logDetails: {
      flexDirection: 'row',
      justifyContent: 'space-between',
  },
  logTimeRow: {
      flexDirection: 'row',
      alignItems: 'center',
  },
  logLabel: {
      color: COLORS.subText,
      fontSize: 12,
  },
  logValue: {
      color: COLORS.text,
      fontSize: 12,
      fontWeight: '600',
  }
});