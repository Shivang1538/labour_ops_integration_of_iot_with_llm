import { useEffect, useState } from "react";
import { View, Text, StyleSheet, Dimensions, ScrollView, ActivityIndicator, TouchableOpacity } from "react-native";
import { LineChart } from "react-native-chart-kit";
import { getAttendance } from "../../services/api";
import { COLORS } from "../../theme/colors";

type AttendanceRecord = {
  id: string;
  date: string;
  payAmount?: number;
  durationMinutes?: number;
};

export default function SalaryScreen() {
  const [loading, setLoading] = useState(true);
  const [monthlySalary, setMonthlySalary] = useState(0);
  const [totalWorkTime, setTotalWorkTime] = useState(0);
  const [chartData, setChartData] = useState<number[]>([]);
  const [chartLabels, setChartLabels] = useState<string[]>([]);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      const data = await getAttendance();
      
      const now = new Date();
      const currentMonthRecords = data.filter((r: AttendanceRecord) => {
        const d = new Date(r.date);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }).sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());

      const totalPay = currentMonthRecords.reduce((sum: number, r: AttendanceRecord) => sum + (r.payAmount || 0), 0);
      const totalMins = currentMonthRecords.reduce((sum: number, r: AttendanceRecord) => sum + (r.durationMinutes || 0), 0);
      
      setMonthlySalary(totalPay);
      setTotalWorkTime(totalMins);

      if (currentMonthRecords.length > 0) {
          setChartData(currentMonthRecords.map((r: AttendanceRecord) => r.payAmount || 0));
          setChartLabels(currentMonthRecords.map((r: AttendanceRecord) => {
              const d = new Date(r.date);
              return `${d.getDate()}`;
          }));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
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
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Text style={styles.title}>Earnings Dashboard</Text>
        <Text style={styles.subtitle}>{new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
      </View>

      <View style={styles.mainCard}>
          <Text style={styles.cardLabel}>Total Estimated Pay</Text>
          <Text style={styles.amount}>₹ {monthlySalary.toLocaleString()}</Text>
          <View style={styles.divider} />
          <View style={styles.cardStats}>
              <View style={styles.cardStatItem}>
                  <Text style={styles.statMiniLabel}>Hours Worked</Text>
                  <Text style={styles.statMiniValue}>{(totalWorkTime / 60).toFixed(1)}h</Text>
              </View>
              <View style={styles.cardStatItem}>
                  <Text style={styles.statMiniLabel}>Avg. Daily</Text>
                  <Text style={styles.statMiniValue}>₹ {chartData.length > 0 ? Math.round(monthlySalary / chartData.length) : 0}</Text>
              </View>
          </View>
      </View>

      <Text style={styles.sectionTitle}>Performance Graph</Text>
      
      <View style={styles.chartCard}>
          {chartData.length > 1 ? (
            <LineChart
              data={{
                labels: chartLabels.length > 6 ? chartLabels.filter((_, i) => i % Math.ceil(chartLabels.length/6) === 0) : chartLabels,
                datasets: [{ data: chartData }],
              }}
              width={Dimensions.get("window").width - 60}
              height={220}
              chartConfig={{
                backgroundColor: COLORS.card,
                backgroundGradientFrom: COLORS.card,
                backgroundGradientTo: COLORS.card,
                decimalPlaces: 0,
                color: (opacity = 1) => `rgba(34, 197, 94, ${opacity})`,
                labelColor: (opacity = 1) => `rgba(148, 163, 184, ${opacity})`,
                style: { borderRadius: 16 },
                propsForDots: {
                  r: "4",
                  strokeWidth: "2",
                  stroke: COLORS.primary
                }
              }}
              bezier
              style={styles.chart}
            />
          ) : (
            <View style={styles.emptyChart}>
                <Text style={styles.emptyText}>Not enough data for graph yet.</Text>
            </View>
          )}
      </View>

      <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>Payment Policy</Text>
          <Text style={styles.infoText}>
              • Salaries are processed on the 1st of every month.{"\n"}
              • Overtime is calculated after 8 hours of daily work.{"\n"}
              • Please report any attendance discrepancies to the manager immediately.
          </Text>
      </View>
      
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    padding: 20,
  },
  header: {
      paddingTop: 40,
      marginBottom: 25,
  },
  title: {
    fontSize: 26,
    fontWeight: "bold",
    color: COLORS.text,
  },
  subtitle: {
      fontSize: 14,
      color: COLORS.subText,
      marginTop: 2,
      textTransform: 'uppercase',
  },
  mainCard: {
    backgroundColor: COLORS.card,
    padding: 25,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#334155',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 15,
    elevation: 10,
  },
  cardLabel: {
      color: COLORS.subText,
      fontSize: 14,
      fontWeight: '600',
  },
  amount: {
    fontSize: 40,
    fontWeight: "bold",
    color: COLORS.primary,
    marginVertical: 10,
  },
  divider: {
      height: 1,
      backgroundColor: '#334155',
      marginVertical: 15,
  },
  cardStats: {
      flexDirection: 'row',
      justifyContent: 'space-between',
  },
  cardStatItem: {
      flex: 1,
  },
  statMiniLabel: {
      color: COLORS.subText,
      fontSize: 11,
      textTransform: 'uppercase',
      letterSpacing: 1,
  },
  statMiniValue: {
      color: COLORS.text,
      fontSize: 18,
      fontWeight: 'bold',
      marginTop: 2,
  },
  sectionTitle: {
      fontSize: 18,
      fontWeight: "bold",
      color: COLORS.text,
      marginTop: 30,
      marginBottom: 15,
  },
  chartCard: {
      backgroundColor: COLORS.card,
      padding: 10,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: '#334155',
      alignItems: 'center',
  },
  chart: {
    marginVertical: 8,
    borderRadius: 16,
  },
  emptyChart: {
      height: 150,
      justifyContent: 'center',
      alignItems: 'center',
  },
  emptyText: {
      color: COLORS.subText,
      fontStyle: 'italic',
  },
  infoBox: {
      marginTop: 25,
      padding: 20,
      backgroundColor: '#0F172A',
      borderRadius: 15,
      borderWidth: 1,
      borderColor: '#1e293b',
  },
  infoTitle: {
      color: COLORS.text,
      fontSize: 15,
      fontWeight: 'bold',
      marginBottom: 10,
  },
  infoText: {
      color: COLORS.subText,
      fontSize: 13,
      lineHeight: 20,
  }
});
