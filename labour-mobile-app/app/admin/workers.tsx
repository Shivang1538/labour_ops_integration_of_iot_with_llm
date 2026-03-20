import { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Picker } from "@react-native-picker/picker";
import { useRouter } from "expo-router";
import {
  getWorkers,
  addWorker,
  deleteWorker,
  registerWorker,
} from "../../services/api";
import { COLORS } from "../../theme/colors";

type Labour = {
  labourId: string;
  name: string;
  skill: string;
  hourlyRate?: number;
  phoneNumber?: string;
};

export default function AdminWorkers() {
  const router = useRouter();
  const [labours, setLabours] = useState<Labour[]>([]);
  const [loading, setLoading] = useState(true);

  // Labour form
  const [labourId, setLabourId] = useState("");
  const [name, setName] = useState("");
  const [skill, setSkill] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");

  // Edit mode
  const [isEditing, setIsEditing] = useState(false);

  // Worker login form
  const [workerUsername, setWorkerUsername] = useState("");
  const [workerPassword, setWorkerPassword] = useState("");
  const [workerName, setWorkerName] = useState("");
  const [selectedLabour, setSelectedLabour] = useState("");

  const [activeTab, setActiveTab] = useState<'manage' | 'login'>('manage');

  useEffect(() => {
    loadLabours();
  }, []);

  async function loadLabours() {
    try {
        setLoading(true);
        const data = await getWorkers();
        setLabours(data);
    } catch (e) {
        console.error(e);
    } finally {
        setLoading(false);
    }
  }

  function resetForm() {
    setLabourId("");
    setName("");
    setSkill("");
    setHourlyRate("");
    setPhoneNumber("");
    setIsEditing(false);
  }

  async function handleSaveLabour() {
    if (!labourId || !name || !skill) {
      Alert.alert("Missing Fields", "ID, Name and Skill are required");
      return;
    }

    try {
        await addWorker({
          labourId: labourId.trim(),
          name: name.trim(),
          skill,
          hourlyRate: hourlyRate ? Number(hourlyRate) : undefined,
          phoneNumber: phoneNumber.trim() || undefined,
        });

        Alert.alert("Success", isEditing ? "Labour updated successfully" : "Labour registered successfully");
        resetForm();
        loadLabours();
    } catch (e: any) {
        Alert.alert("Error", e.message || "Failed to save labour");
    }
  }

  function handleEditLabour(item: Labour) {
    setLabourId(item.labourId);
    setName(item.name);
    setSkill(item.skill);
    setHourlyRate(item.hourlyRate !== undefined ? String(item.hourlyRate) : "");
    setPhoneNumber(item.phoneNumber || "");
    setIsEditing(true);
    // Scroll to top or just focus?
  }

  async function handleDeleteLabour(id: string) {
    Alert.alert("Delete Labour", "Are you sure? This will remove the worker record.", [
        { text: "Cancel", style: "cancel" },
        { 
            text: "Delete", 
            style: "destructive", 
            onPress: async () => {
                await deleteWorker(id);
                if (id === labourId) resetForm();
                loadLabours();
            } 
        }
    ]);
  }

  async function handleCreateWorker() {
    if (!workerUsername || !workerPassword || !workerName || !selectedLabour) {
      Alert.alert("Missing Fields", "Please fill all fields for login account.");
      return;
    }

    try {
        await registerWorker({
          username: workerUsername.trim(),
          password: workerPassword.trim(),
          name: workerName.trim(),
          labourId: selectedLabour,
        });

        Alert.alert("Success", "Worker login account created!");
        setWorkerUsername("");
        setWorkerPassword("");
        setWorkerName("");
        setSelectedLabour("");
    } catch (e: any) {
        Alert.alert("Error", e.message || "Failed to create account");
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Workforce</Text>
        <View style={styles.tabBar}>
            <TouchableOpacity 
                style={[styles.tab, activeTab === 'manage' && styles.activeTab]} 
                onPress={() => setActiveTab('manage')}
            >
                <Text style={[styles.tabText, activeTab === 'manage' && styles.activeTabText]}>Register</Text>
            </TouchableOpacity>
            <TouchableOpacity 
                style={[styles.tab, activeTab === 'login' && styles.activeTab]} 
                onPress={() => setActiveTab('login')}
            >
                <Text style={[styles.tabText, activeTab === 'login' && styles.activeTabText]}>Accounts</Text>
            </TouchableOpacity>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 20 }}>
        {activeTab === 'manage' ? (
            <>
                <View style={styles.card}>
                    <Text style={styles.cardTitle}>{isEditing ? "Edit Worker Details" : "New Worker Registration"}</Text>
                    
                    <TextInput
                      placeholder="Labour ID (Unique)"
                      placeholderTextColor={COLORS.subText}
                      value={labourId}
                      onChangeText={setLabourId}
                      editable={!isEditing}
                      style={[styles.input, isEditing && { opacity: 0.6 }]}
                    />

                    <TextInput
                      placeholder="Full Name"
                      placeholderTextColor={COLORS.subText}
                      value={name}
                      onChangeText={setName}
                      style={styles.input}
                    />

                    <View style={styles.pickerContainer}>
                        <Picker
                          selectedValue={skill}
                          onValueChange={(value) => setSkill(value)}
                          style={styles.picker}
                          dropdownIconColor={COLORS.primary}
                        >
                          <Picker.Item label="Select Trade / Skill" value="" color={COLORS.subText} />
                          <Picker.Item label="Unskilled / Helper" value="Unskilled Labour / Helper" />
                          <Picker.Item label="Mason Helper" value="Mason Helper / Semi-skilled" />
                          <Picker.Item label="Mason (Rajmistri)" value="Mason (Rajmistri)" />
                          <Picker.Item label="Electrician" value="Electrician (Site)" />
                          <Picker.Item label="Plumber" value="Plumber (Site)" />
                          <Picker.Item label="Carpenter" value="Carpenter" />
                          <Picker.Item label="Steel Fixer" value="Steel Fixer" />
                        </Picker>
                    </View>

                    <TextInput
                      placeholder="Hourly Rate (₹)"
                      placeholderTextColor={COLORS.subText}
                      value={hourlyRate}
                      onChangeText={setHourlyRate}
                      keyboardType="numeric"
                      style={styles.input}
                    />
                    <TextInput
                      placeholder="WhatsApp Phone (e.g. 919876543210)"
                      placeholderTextColor={COLORS.subText}
                      value={phoneNumber}
                      onChangeText={setPhoneNumber}
                      keyboardType="phone-pad"
                      style={styles.input}
                    />

                    <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveLabour}>
                      <Text style={styles.btnText}>
                        {isEditing ? "UPDATE WORKER" : "REGISTER WORKER"}
                      </Text>
                    </TouchableOpacity>

                    {isEditing && (
                      <TouchableOpacity style={styles.cancelBtn} onPress={resetForm}>
                        <Text style={styles.cancelText}>CANCEL EDIT</Text>
                      </TouchableOpacity>
                    )}
                </View>

                <Text style={styles.sectionTitle}>Active Workforce ({labours.length})</Text>
                
                {labours.map((item) => (
                    <View key={item.labourId} style={styles.workerRow}>
                        <View style={styles.workerInfo}>
                            <Text style={styles.workerName}>{item.name}</Text>
                            <Text style={styles.workerSub}>{item.labourId} • {item.skill}</Text>
                            <Text style={styles.workerRate}>₹{item.hourlyRate}/hr</Text>
                        </View>
                        
                        <View style={styles.actionColumn}>
                            <TouchableOpacity 
                                style={styles.faceBtn}
                                onPress={() => router.push(`/admin/register-face?labourId=${item.labourId}`)}
                            >
                                <Text style={styles.faceBtnText}>SCAN FACE</Text>
                            </TouchableOpacity>
                            <View style={styles.bottomActions}>
                                <TouchableOpacity onPress={() => handleEditLabour(item)}>
                                    <Text style={styles.editLink}>Edit</Text>
                                </TouchableOpacity>
                                <TouchableOpacity onPress={() => handleDeleteLabour(item.labourId)}>
                                    <Text style={styles.deleteLink}>Delete</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                ))}
            </>
        ) : (
            <View style={styles.card}>
                <Text style={styles.cardTitle}>Create App Access</Text>
                <Text style={styles.cardSubtitle}>Assign a login username and password to a registered worker.</Text>
                
                <TextInput
                  placeholder="Username"
                  placeholderTextColor={COLORS.subText}
                  value={workerUsername}
                  onChangeText={setWorkerUsername}
                  autoCapitalize="none"
                  style={styles.input}
                />

                <TextInput
                  placeholder="Password"
                  placeholderTextColor={COLORS.subText}
                  secureTextEntry
                  value={workerPassword}
                  onChangeText={setWorkerPassword}
                  style={styles.input}
                />

                <TextInput
                  placeholder="Display Name"
                  placeholderTextColor={COLORS.subText}
                  value={workerName}
                  onChangeText={setWorkerName}
                  style={styles.input}
                />

                <View style={styles.pickerContainer}>
                    <Picker
                      selectedValue={selectedLabour}
                      onValueChange={(value) => setSelectedLabour(value)}
                      style={styles.picker}
                      dropdownIconColor={COLORS.primary}
                    >
                      <Picker.Item label="Link to Labour ID" value="" color={COLORS.subText} />
                      {labours.map((labour) => (
                        <Picker.Item
                          key={labour.labourId}
                          label={`${labour.name} (${labour.labourId})`}
                          value={labour.labourId}
                        />
                      ))}
                    </Picker>
                </View>

                <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateWorker}>
                  <Text style={styles.btnText}>CREATE ACCOUNT</Text>
                </TouchableOpacity>
            </View>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
      paddingTop: 60,
      backgroundColor: COLORS.card,
      borderBottomWidth: 1,
      borderBottomColor: "#334155",
  },
  headerTitle: {
      fontSize: 28,
      fontWeight: "bold",
      color: COLORS.text,
      paddingHorizontal: 20,
      marginBottom: 20,
  },
  tabBar: {
      flexDirection: 'row',
      paddingHorizontal: 20,
  },
  tab: {
      paddingVertical: 12,
      marginRight: 25,
      borderBottomWidth: 2,
      borderBottomColor: 'transparent',
  },
  activeTab: {
      borderBottomColor: COLORS.primary,
  },
  tabText: {
      color: COLORS.subText,
      fontWeight: '600',
      fontSize: 16,
  },
  activeTabText: {
      color: COLORS.primary,
  },
  card: {
    backgroundColor: COLORS.card,
    padding: 24,
    borderRadius: 20,
    marginBottom: 25,
    borderWidth: 1,
    borderColor: "#334155",
  },
  cardTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      color: COLORS.text,
      marginBottom: 5,
  },
  cardSubtitle: {
      fontSize: 13,
      color: COLORS.subText,
      marginBottom: 20,
  },
  input: {
    backgroundColor: "#0F172A",
    padding: 16,
    borderRadius: 12,
    color: COLORS.text,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: "#334155",
  },
  pickerContainer: {
    backgroundColor: "#0F172A",
    borderRadius: 12,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: "#334155",
    overflow: 'hidden',
  },
  picker: {
    color: COLORS.text,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    padding: 18,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 10,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 5,
  },
  btnText: {
    color: "#fff",
    fontWeight: "bold",
    fontSize: 16,
  },
  cancelBtn: {
      alignItems: 'center',
      marginTop: 15,
  },
  cancelText: {
      color: COLORS.danger,
      fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 18,
    color: COLORS.text,
    fontWeight: "bold",
    marginBottom: 15,
  },
  workerRow: {
    backgroundColor: COLORS.card,
    padding: 18,
    borderRadius: 16,
    marginBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#334155",
  },
  workerInfo: {
      flex: 1,
  },
  workerName: {
    color: COLORS.text,
    fontWeight: "bold",
    fontSize: 16,
  },
  workerSub: {
    color: COLORS.subText,
    fontSize: 12,
    marginTop: 2,
  },
  workerRate: {
      color: COLORS.primary,
      fontWeight: 'bold',
      fontSize: 14,
      marginTop: 4,
  },
  actionColumn: {
      alignItems: 'flex-end',
      gap: 10,
  },
  faceBtn: {
      backgroundColor: '#0F172A',
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: COLORS.primary + '40',
  },
  faceBtnText: {
      color: COLORS.primary,
      fontWeight: 'bold',
      fontSize: 11,
  },
  bottomActions: {
      flexDirection: 'row',
      gap: 12,
  },
  editLink: {
      color: COLORS.accent,
      fontSize: 12,
      fontWeight: '600',
  },
  deleteLink: {
      color: COLORS.danger,
      fontSize: 12,
      fontWeight: '600',
  }
});