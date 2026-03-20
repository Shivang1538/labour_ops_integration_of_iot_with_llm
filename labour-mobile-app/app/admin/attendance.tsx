import { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Alert,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import {
  getAttendance,
  deleteAttendance,
  addAttendance,
} from "../../services/api";
import { COLORS } from "../../theme/colors";

type AttendanceRecord = {
  id: string;
  labourId?: string;
  name: string;
  date?: string;
  inTime?: string;
  outTime?: string;
  durationMinutes?: number;
  hourlyRate?: number;
  payAmount?: number;
};

export default function AdminAttendance() {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [labourId, setLabourId] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [inTime, setInTime] = useState("");
  const [outTime, setOutTime] = useState("");

  useEffect(() => {
    loadAttendance();
  }, []);

  async function loadAttendance() {
    try {
      const data = await getAttendance();
      // Sort by date descending
      const sorted = data.sort((a: any, b: any) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
      setRecords(sorted);
    } catch (err) {
      Alert.alert("Error", err instanceof Error ? err.message : "Failed to load attendance");
    }
  }

  async function handleDelete(id: string) {
    Alert.alert(
        "Delete Record",
        "Are you sure you want to delete this attendance record?",
        [
            { text: "Cancel", style: "cancel" },
            { 
                text: "Delete", 
                style: "destructive",
                onPress: async () => {
                    await deleteAttendance(id);
                    loadAttendance();
                }
            }
        ]
    );
  }

  async function handleAdd() {
    if (!labourId || !name || !date || !inTime || !outTime) {
        Alert.alert("Missing Fields", "Please fill all fields for manual attendance.");
        return;
    }
    
    try {
        await addAttendance({
            labourId,
            name,
            date,
            inTime,
            outTime,
        });

        setLabourId("");
        setName("");
        setDate("");
        setInTime("");
        setOutTime("");

        loadAttendance();
        Alert.alert("Success", "Attendance added manually.");
    } catch (e: any) {
        Alert.alert("Error", e.message || "Failed to add attendance");
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Attendance Management</Text>
      
      <ScrollView showsVerticalScrollIndicator={false}>
          <View style={styles.formCard}>
              <Text style={styles.sectionTitle}>Manual Entry</Text>
              
              <TextInput
                placeholder="Labour ID (e.g. A111)"
                placeholderTextColor={COLORS.subText}
                value={labourId}
                onChangeText={setLabourId}
                style={styles.input}
              />
              <TextInput
                placeholder="Name"
                placeholderTextColor={COLORS.subText}
                value={name}
                onChangeText={setName}
                style={styles.input}
              />
              <TextInput
                placeholder="Date (YYYY-MM-DD)"
                placeholderTextColor={COLORS.subText}
                value={date}
                onChangeText={setDate}
                style={styles.input}
              />
              <View style={styles.rowInputs}>
                  <TextInput
                    placeholder="In (09:00)"
                    placeholderTextColor={COLORS.subText}
                    value={inTime}
                    onChangeText={setInTime}
                    style={[styles.input, { flex: 1, marginRight: 10 }]}
                  />
                  <TextInput
                    placeholder="Out (18:00)"
                    placeholderTextColor={COLORS.subText}
                    value={outTime}
                    onChangeText={setOutTime}
                    style={[styles.input, { flex: 1 }]}
                  />
              </View>

              <TouchableOpacity style={styles.addBtn} onPress={handleAdd}>
                  <Text style={styles.addBtnText}>ADD RECORD</Text>
              </TouchableOpacity>
          </View>

          <Text style={styles.sectionTitle}>Recent Records</Text>
          
          <View style={styles.listContainer}>
              {records.map((item) => (
                  <View key={item.id} style={styles.recordCard}>
                    <View style={styles.recordHeader}>
                        <View>
                            <Text style={styles.recordName}>{item.name}</Text>
                            <Text style={styles.recordId}>{item.labourId}</Text>
                        </View>
                        <Text style={styles.recordDate}>{item.date}</Text>
                    </View>

                    <View style={styles.recordStats}>
                        <View style={styles.statBox}>
                            <Text style={styles.statLabel}>Time</Text>
                            <Text style={styles.statValue}>{item.inTime} - {item.outTime}</Text>
                        </View>
                        <View style={styles.statBox}>
                            <Text style={styles.statLabel}>Duration</Text>
                            <Text style={styles.statValue}>{item.durationMinutes}m</Text>
                        </View>
                        <View style={styles.statBox}>
                            <Text style={styles.statLabel}>Pay</Text>
                            <Text style={[styles.statValue, { color: COLORS.primary }]}>₹{item.payAmount}</Text>
                        </View>
                    </View>

                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={() => handleDelete(item.id)}
                    >
                      <Text style={styles.deleteText}>DELETE</Text>
                    </TouchableOpacity>
                  </View>
              ))}
          </View>
          
          <View style={{ height: 40 }} />
      </ScrollView>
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
      marginBottom: 20 
  },
  sectionTitle: { 
      fontSize: 18, 
      fontWeight: "bold", 
      color: COLORS.text,
      marginTop: 20,
      marginBottom: 15,
  },
  formCard: {
      backgroundColor: COLORS.card,
      padding: 20,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: "#334155",
  },
  input: {
    backgroundColor: "#0F172A",
    padding: 14,
    borderRadius: 10,
    color: COLORS.text,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#334155",
  },
  rowInputs: {
      flexDirection: 'row',
      marginBottom: 0,
  },
  addBtn: {
      backgroundColor: COLORS.primary,
      padding: 16,
      borderRadius: 12,
      alignItems: "center",
      marginTop: 8,
  },
  addBtnText: {
      color: "#fff",
      fontWeight: "bold",
      fontSize: 16,
  },
  listContainer: {
      marginTop: 5,
  },
  recordCard: {
      backgroundColor: COLORS.card,
      padding: 15,
      borderRadius: 14,
      marginBottom: 15,
      borderWidth: 1,
      borderColor: "#334155",
  },
  recordHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      marginBottom: 12,
  },
  recordName: {
      color: COLORS.text,
      fontSize: 16,
      fontWeight: 'bold',
  },
  recordId: {
      color: COLORS.subText,
      fontSize: 13,
  },
  recordDate: {
      color: COLORS.accent,
      fontSize: 14,
      fontWeight: '600',
  },
  recordStats: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      backgroundColor: '#0F172A',
      padding: 10,
      borderRadius: 10,
      marginBottom: 12,
  },
  statBox: {
      alignItems: 'center',
  },
  statLabel: {
      color: COLORS.subText,
      fontSize: 11,
      textTransform: 'uppercase',
  },
  statValue: {
      color: COLORS.text,
      fontSize: 14,
      fontWeight: 'bold',
      marginTop: 2,
  },
  deleteBtn: {
    alignSelf: 'flex-end',
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  deleteText: {
    color: COLORS.danger,
    fontWeight: "600",
    fontSize: 12,
  },
});