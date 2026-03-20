import { useEffect, useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, ScrollView } from "react-native";
import { getAttendance } from "../../services/api";
import { COLORS } from "../../theme/colors";

type AttendanceRecord = {
  id: string;
  labourId: string;
  name: string;
  date: string;
  inTime: string;
  outTime?: string;
  durationMinutes?: number;
  payAmount?: number;
};

type WorkerSummary = {
  labourId: string;
  name: string;
  totalMinutes: number;
  totalPay: number;
  records: AttendanceRecord[];
};

export default function AdminPayments() {
  const [loading, setLoading] = useState(true);
  const [workerSummaries, setWorkerSummaries] = useState<WorkerSummary[]>([]);
  const [filterToday, setFilterToday] = useState(false);

  useEffect(() => {
    loadData();
  }, [filterToday]);

  const loadData = async () => {
    setLoading(true);
    try {
      const records: AttendanceRecord[] = await getAttendance();
      const today = new Date().toISOString().split("T")[0];
      
      const filtered = filterToday 
        ? records.filter(r => r.date === today)
        : records;

      const summaries: Record<string, WorkerSummary> = {};
      
      filtered.forEach(r => {
        if (!summaries[r.labourId]) {
          summaries[r.labourId] = {
            labourId: r.labourId,
            name: r.name,
            totalMinutes: 0,
            totalPay: 0,
            records: []
          };
        }
        summaries[r.labourId].totalMinutes += r.durationMinutes || 0;
        summaries[r.labourId].totalPay += r.payAmount || 0;
        summaries[r.labourId].records.push(r);
      });

      setWorkerSummaries(Object.values(summaries).sort((a, b) => b.totalPay - a.totalPay));
    } catch (err) {
      console.error("Load Data Error:", err);
    } finally {
      setLoading(false);
    }
  };

  const renderWorker = ({ item }: { item: WorkerSummary }) => (
    <View style={styles.workerCard}>
      <View style={styles.cardHeader}>
        <View>
          <Text style={styles.workerName}>{item.name}</Text>
          <Text style={styles.workerId}>ID: {item.labourId}</Text>
        </View>
        <View style={styles.payBadge}>
          <Text style={styles.payAmount}>₹{item.totalPay.toLocaleString()}</Text>
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>TOTAL HOURS</Text>
          <Text style={styles.statValue}>{(item.totalMinutes / 60).toFixed(1)}h</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>SESSIONS</Text>
          <Text style={styles.statValue}>{item.records.length}</Text>
        </View>
        <View style={styles.statBox}>
            <Text style={styles.statLabel}>AVG / SESSION</Text>
            <Text style={styles.statValue}>₹{Math.round(item.totalPay / item.records.length)}</Text>
        </View>
      </View>

      <View style={styles.divider} />
      <Text style={styles.recentTitle}>Recent Activity</Text>
      {item.records.slice(-3).reverse().map(r => (
        <View key={r.id} style={styles.miniRow}>
          <Text style={styles.miniDate}>{new Date(r.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</Text>
          <Text style={styles.miniTime}>{r.inTime} - {r.outTime || "..."}</Text>
          <Text style={styles.miniPay}>₹{r.payAmount || 0}</Text>
        </View>
      ))}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
            <Text style={styles.title}>Payroll & Pay</Text>
            <Text style={styles.subtitle}>{workerSummaries.length} Active Workers</Text>
        </View>
        <TouchableOpacity 
          style={[styles.filterBtn, filterToday && styles.filterBtnActive]}
          onPress={() => setFilterToday(!filterToday)}
        >
          <Text style={[styles.filterText, filterToday && styles.filterTextActive]}>
            {filterToday ? "Today" : "All Time"}
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={workerSummaries}
          renderItem={renderWorker}
          keyExtractor={item => item.labourId}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
                <Text style={styles.emptyIcon}>💰</Text>
                <Text style={styles.empty}>No payroll records found.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    paddingTop: 60,
    paddingBottom: 25,
    paddingHorizontal: 20,
    backgroundColor: COLORS.card,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#334155",
  },
  title: { fontSize: 26, fontWeight: "bold", color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.subText, marginTop: 2 },
  filterBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: 'rgba(34, 197, 94, 0.1)',
  },
  filterBtnActive: { backgroundColor: COLORS.primary },
  filterText: { color: COLORS.primary, fontWeight: "bold", fontSize: 13 },
  filterTextActive: { color: "#fff" },
  list: { padding: 16, paddingBottom: 40 },
  loading: { flex: 1, justifyContent: "center", alignItems: "center" },
  workerCard: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#334155",
  },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  workerName: { fontSize: 18, fontWeight: "bold", color: COLORS.text },
  workerId: { fontSize: 13, color: COLORS.subText, marginTop: 2 },
  payBadge: { backgroundColor: "#0F172A", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: COLORS.primary + '40' },
  payAmount: { color: COLORS.primary, fontWeight: "bold", fontSize: 18 },
  statsRow: { flexDirection: "row", justifyContent: 'space-between', marginBottom: 20, backgroundColor: '#0F172A', padding: 12, borderRadius: 15 },
  statBox: { alignItems: 'center' },
  statLabel: { fontSize: 10, color: COLORS.subText, letterSpacing: 0.5, marginBottom: 4, fontWeight: '600' },
  statValue: { fontSize: 15, fontWeight: "bold", color: COLORS.text },
  divider: { height: 1, backgroundColor: "#334155", marginBottom: 16 },
  recentTitle: { fontSize: 11, fontWeight: "bold", color: COLORS.subText, marginBottom: 12, textTransform: "uppercase", letterSpacing: 1 },
  miniRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8, alignItems: 'center' },
  miniDate: { fontSize: 13, color: COLORS.text, width: 70, fontWeight: '500' },
  miniTime: { fontSize: 12, color: COLORS.subText, flex: 1 },
  miniPay: { fontSize: 13, fontWeight: "bold", color: COLORS.text },
  emptyContainer: { alignItems: 'center', marginTop: 100 },
  emptyIcon: { fontSize: 50, marginBottom: 10 },
  empty: { textAlign: "center", color: COLORS.subText, fontSize: 16 },
});
