import AsyncStorage from "@react-native-async-storage/async-storage";

const DEFAULT_BASE_URL = "http://10.104.23.135:5000";
let CURRENT_BASE_URL = DEFAULT_BASE_URL;
let isInitialized = false;

async function ensureInitialized() {
    if (isInitialized) return;
    const val = await AsyncStorage.getItem("customBaseUrl");
    if (val) CURRENT_BASE_URL = val;
    isInitialized = true;
}

export const getBaseUrl = () => CURRENT_BASE_URL;

export const setCustomBaseUrl = async (url) => {
    let finalUrl = url;
    if (url && !url.startsWith("http")) {
        finalUrl = `http://${url}`;
    }
    if (finalUrl && !finalUrl.includes(":")) {
        finalUrl = `${finalUrl}:5000`;
    }
    
    if (finalUrl) {
        await AsyncStorage.setItem("customBaseUrl", finalUrl);
        CURRENT_BASE_URL = finalUrl;
    } else {
        await AsyncStorage.removeItem("customBaseUrl");
        CURRENT_BASE_URL = DEFAULT_BASE_URL;
    }
    return CURRENT_BASE_URL;
};

// ========================
// TOKEN HELPERS
// ========================
async function getToken() {
  return await AsyncStorage.getItem("authToken");
}

async function setToken(token) {
  await AsyncStorage.setItem("authToken", token);
}

async function clearToken() {
  await AsyncStorage.removeItem("authToken");
}

// ========================
// GENERIC REQUEST WRAPPER
// ========================
async function request(endpoint, method = "GET", body = null) {
  await ensureInitialized();
  const token = await getToken();

  const headers = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const baseUrl = getBaseUrl();
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null,
  });

  if (response.status === 401) {
    await clearToken();
    throw new Error("Session expired. Please login again.");
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong");
  }

  return data;
}

//
// ========================
// AUTH APIs
// ========================
//

// LOGIN (with trim on username & password)
export async function login(username, password) {
  const cleanUsername = username.trim();
  const cleanPassword = password.trim();

  const data = await request("/api/auth/login", "POST", {
    username: cleanUsername,
    password: cleanPassword,
  });

  if (data.token) {
    await setToken(data.token);
  }

  return data;
}

// LOGOUT
export async function logout() {
  await clearToken();
}

// GET CURRENT USER
export async function getCurrentUser() {
  const data = await request("/api/auth/me");
  return data.user;
}

// REGISTER WORKER (Admin Only)
export async function registerWorker({ username, password, name, labourId }) {
  return await request("/api/auth/register-worker", "POST", {
    username,
    password,
    name,
    labourId,
  });
}

//
// ========================
// LABOUR APIs (Admin)
// ========================
//

// GET ALL LABOURS
export async function getWorkers() {
  const data = await request("/api/labours");
  return data.labours;
}

// ADD OR UPDATE LABOUR
export async function addWorker({ labourId, name, skill, hourlyRate, phoneNumber }) {
  return await request("/api/labours", "POST", { labourId, name, skill, hourlyRate, phoneNumber });
}

// DELETE LABOUR
export async function deleteWorker(labourId) {
  return await request(`/api/labours/${labourId}`, "DELETE");
}

//
// ========================
// ATTENDANCE APIs
// ========================
//

// GET ATTENDANCE
// Admin -> gets all
// Worker -> gets only own
export async function getAttendance() {
  return await request("/api/attendance");
}

// ADD MANUAL ATTENDANCE (Admin)
export async function addAttendance(attendanceData) {
  return await request("/api/attendance", "POST", attendanceData);
}

// DELETE ATTENDANCE (Admin)
export async function deleteAttendance(id) {
  return await request(`/api/attendance/${id}`, "DELETE");
}

//
// ========================
// AI ASSISTANT APIs
// ========================

export async function askAssistant(question) {
    return await request("/api/assistant/chat", "POST", { question });
}

//
// ========================
// FRONTEND SALARY HELPERS
// ========================
//

// Calculate total salary from attendance array
export function calculateTotalSalary(records) {
  if (!records || records.length === 0) return 0;

  return records.reduce((total, record) => {
    return total + (record.payAmount || 0);
  }, 0);
}

// Calculate attendance percentage
export function calculateAttendancePercentage(records, totalWorkingDays) {
  if (!records || totalWorkingDays === 0) return 0;

  const presentDays = records.length;
  return Math.round((presentDays / totalWorkingDays) * 100);
}