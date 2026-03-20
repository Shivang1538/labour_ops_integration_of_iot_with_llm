// frontend/src/App.js
import { useEffect, useState } from "react";
import axios from "axios";
import "./App.css";

const DEFAULT_SKILL_RATES = {
  "Unskilled Labour / Helper": 60,
  "Mason Helper / Semi-skilled": 70,
  "Mason (Rajmistri)": 100,
  "Carpenter": 100,
  "Steel Fixer / Bar Bender": 100,
  "Electrician (Site)": 110,
  "Plumber (Site)": 110,
  "Painter (Finishing Labour)": 80,
  "Tile / Marble Fitter": 100,
  "Machine Operator": 125,
};

function App() {
  const [auth, setAuth] = useState(null); // { token, role, labourId, name, username }
  const [hasAdmin, setHasAdmin] = useState(null); // null | true | false

  const [labours, setLabours] = useState([]);
  const [skillRates, setSkillRates] = useState(DEFAULT_SKILL_RATES);
  const [records, setRecords] = useState([]);
  const [loadingAttendance, setLoadingAttendance] = useState(false);

  const [labourForm, setLabourForm] = useState({
    labourId: "",
    name: "",
    skill: "",
    hourlyRate: "",
  });

  const [attendanceForm, setAttendanceForm] = useState({
    labourId: "",
    name: "",
    date: "",
    inTime: "",
    outTime: "",
    durationMinutes: "",
  });

  const [workerForm, setWorkerForm] = useState({
    username: "",
    password: "",
    name: "",
    labourId: "",
  });

  // login state
  const [loginMode, setLoginMode] = useState("admin"); // "admin" | "worker"
  const [loginForm, setLoginForm] = useState({
    username: "",
    password: "",
  });
  const [loginError, setLoginError] = useState("");
  const [adminRegForm, setAdminRegForm] = useState({
    username: "",
    password: "",
    name: "",
  });
  const [adminRegError, setAdminRegError] = useState("");

  const isAdmin = auth?.role === "admin";

  // ------------ axios auth setup ------------
  useEffect(() => {
    const stored = localStorage.getItem("auth");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        setAuth(parsed);
        axios.defaults.headers.common["Authorization"] =
          "Bearer " + parsed.token;
      } catch {
        // ignore
      }
    }
  }, []);

  // Check if admin exists
  useEffect(() => {
    const checkAdmin = async () => {
      try {
        const res = await axios.get("/api/auth/has-admin");
        setHasAdmin(res.data.hasAdmin);
      } catch (err) {
        console.error("Failed to check admin", err);
        setHasAdmin(true); // fallback: assume admin exists
      }
    };
    checkAdmin();
  }, []);

  // Fetch data after login
  useEffect(() => {
    if (!auth) return;

    const fetchLabours = async () => {
      if (!isAdmin) return;
      try {
        const res = await axios.get("/api/labours");
        setLabours(res.data.labours || []);
        setSkillRates(res.data.skillRates || DEFAULT_SKILL_RATES);
      } catch (err) {
        console.error("Failed to fetch labours", err);
        setSkillRates(DEFAULT_SKILL_RATES);
      }
    };

    const fetchAttendance = async () => {
      try {
        setLoadingAttendance(true);
        const res = await axios.get("/api/attendance");
        setRecords(res.data || []);
      } catch (err) {
        console.error("Failed to fetch attendance", err);
      } finally {
        setLoadingAttendance(false);
      }
    };

    fetchLabours();
    fetchAttendance();
  }, [auth, isAdmin]);

  // ------------ handlers ------------
  const handleLabourChange = (e) => {
    const { name, value } = e.target;
    setLabourForm((prev) => {
      const updated = { ...prev, [name]: value };
      if (name === "skill" && value && skillRates[value]) {
        if (!prev.hourlyRate) {
          updated.hourlyRate = skillRates[value];
        }
      }
      return updated;
    });
  };

  const handleAttendanceChange = (e) => {
    const { name, value } = e.target;
    setAttendanceForm((prev) => ({ ...prev, [name]: value }));
  };

  const onSelectLabourForAttendance = (labourId) => {
    const labour = labours.find((l) => l.labourId === labourId);
    if (!labour) return;
    setAttendanceForm((prev) => ({
      ...prev,
      labourId: labour.labourId,
      name: labour.name,
    }));
  };

  const handleSaveLabour = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        labourId: labourForm.labourId.trim(),
        name: labourForm.name.trim(),
        skill: labourForm.skill,
        hourlyRate: labourForm.hourlyRate
          ? Number(labourForm.hourlyRate)
          : undefined,
      };
      if (!payload.labourId || !payload.name || !payload.skill) return;
      await axios.post("/api/labours", payload);
      setLabourForm({
        labourId: "",
        name: "",
        skill: "",
        hourlyRate: "",
      });
      const res = await axios.get("/api/labours");
      setLabours(res.data.labours || []);
    } catch (err) {
      console.error("Failed to save labour", err);
    }
  };

  const handleSaveAttendance = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...attendanceForm,
        durationMinutes: attendanceForm.durationMinutes
          ? Number(attendanceForm.durationMinutes)
          : null,
      };
      await axios.post("/api/attendance", payload);
      setAttendanceForm({
        labourId: "",
        name: "",
        date: "",
        inTime: "",
        outTime: "",
        durationMinutes: "",
      });
      const res = await axios.get("/api/attendance");
      setRecords(res.data || []);
    } catch (err) {
      console.error("Failed to add attendance", err);
    }
  };

  const handleDeleteLabour = async (labourId) => {
    if (!window.confirm(`Delete labour ${labourId}?`)) return;
    try {
      await axios.delete(`/api/labours/${labourId}`);
      const res = await axios.get("/api/labours");
      setLabours(res.data.labours || []);
    } catch (err) {
      console.error("Failed to delete labour", err);
    }
  };

  const handleDeleteAttendance = async (id) => {
    if (!window.confirm("Delete this attendance record?")) return;
    try {
      await axios.delete(`/api/attendance/${id}`);
      // then update state:
      setRecords((prev) => prev.filter((row) => row.id !== id));
    } catch (err) {
      console.error("Failed to delete attendance:", err.response?.data || err.message);
    }
  };


  const handleRegisterWorker = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        username: workerForm.username.trim(),
        password: workerForm.password,
        name: workerForm.name.trim(),
        labourId: workerForm.labourId.trim(),
      };
      if (!payload.username || !payload.password || !payload.name || !payload.labourId) return;
      await axios.post("/api/auth/register-worker", payload);
      setWorkerForm({ username: "", password: "", name: "", labourId: "" });
      alert("Worker account created successfully.");
    } catch (err) {
      console.error("Failed to register worker", err);
      alert(
        err.response?.data?.error || "Failed to register worker. Check console."
      );
    }
  };

  // ------------ AUTH HANDLERS ------------
  const handleAdminRegister = async (e) => {
    e.preventDefault();
    setAdminRegError("");
    try {
      const payload = {
        username: adminRegForm.username.trim(),
        password: adminRegForm.password,
        name: adminRegForm.name.trim(),
      };
      if (!payload.username || !payload.password || !payload.name) {
        setAdminRegError("All fields are required.");
        return;
      }
      const res = await axios.post("/api/auth/register-admin", payload);
      const { token, user } = res.data;
      const authObj = {
        token,
        role: user.role,
        labourId: user.labourId,
        name: user.name,
        username: user.username,
      };
      setAuth(authObj);
      localStorage.setItem("auth", JSON.stringify(authObj));
      axios.defaults.headers.common["Authorization"] = "Bearer " + token;
      setHasAdmin(true);
    } catch (err) {
      console.error("Failed to register admin", err);
      setAdminRegError(
        err.response?.data?.error || "Failed to register admin."
      );
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    try {
      const payload = {
        username: loginForm.username.trim(),
        password: loginForm.password,
      };
      if (!payload.username || !payload.password) {
        setLoginError("Please enter username and password.");
        return;
      }
      const res = await axios.post("/api/auth/login", payload);
      const { token, user } = res.data;
      const authObj = {
        token,
        role: user.role,
        labourId: user.labourId,
        name: user.name,
        username: user.username,
      };
      setAuth(authObj);
      localStorage.setItem("auth", JSON.stringify(authObj));
      axios.defaults.headers.common["Authorization"] = "Bearer " + token;
      setLoginForm({ username: "", password: "" });
    } catch (err) {
      console.error("Failed to login", err);
      setLoginError(err.response?.data?.error || "Login failed.");
    }
  };

  const handleLogout = () => {
    setAuth(null);
    localStorage.removeItem("auth");
    delete axios.defaults.headers.common["Authorization"];
  };

  // visible records for worker
  const visibleRecords =
    auth?.role === "worker" && auth.labourId
      ? records.filter((r) => r.labourId === auth.labourId)
      : records;

  // ------------ RENDER: Auth screens ------------
  if (!auth) {
    return (
      <>
        <header className="app-header">
          <h1>BuildEx Labour Management System</h1>
          <p className="tagline">
            Smart Attendance · Skill-Based Payment · Private Worker Access
          </p>
        </header>
        <main className="container">
          {hasAdmin === false ? (
            <section className="card login-card">
              <h2>Create Admin Account</h2>
              <p className="card-subtitle">
                No admin found. Register the first admin to manage this site.
              </p>
              <form onSubmit={handleAdminRegister} className="login-form">
                <label>
                  Admin Username
                  <input
                    value={adminRegForm.username}
                    onChange={(e) =>
                      setAdminRegForm((p) => ({
                        ...p,
                        username: e.target.value,
                      }))
                    }
                    placeholder="admin username"
                  />
                </label>
                <label>
                  Admin Name
                  <input
                    value={adminRegForm.name}
                    onChange={(e) =>
                      setAdminRegForm((p) => ({ ...p, name: e.target.value }))
                    }
                    placeholder="Full name"
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    value={adminRegForm.password}
                    onChange={(e) =>
                      setAdminRegForm((p) => ({
                        ...p,
                        password: e.target.value,
                      }))
                    }
                    placeholder="password"
                  />
                </label>
                <button type="submit">Create Admin</button>
                {adminRegError && (
                  <p className="error-text">{adminRegError}</p>
                )}
              </form>
            </section>
          ) : (
            <section className="card login-card">
              <h2>Login</h2>
              <p className="card-subtitle">
                Admins manage all records. Workers can only see their own
                attendance and payments.
              </p>

              <div className="login-tabs">
                <button
                  type="button"
                  className={loginMode === "admin" ? "active" : ""}
                  onClick={() => {
                    setLoginMode("admin");
                    setLoginError("");
                  }}
                >
                  Admin
                </button>
                <button
                  type="button"
                  className={loginMode === "worker" ? "active" : ""}
                  onClick={() => {
                    setLoginMode("worker");
                    setLoginError("");
                  }}
                >
                  Worker
                </button>
              </div>

              <form onSubmit={handleLogin} className="login-form">
                <label>
                  Username
                  <input
                    value={loginForm.username}
                    onChange={(e) =>
                      setLoginForm((p) => ({ ...p, username: e.target.value }))
                    }
                    placeholder={
                      loginMode === "admin"
                        ? "Admin username"
                        : "Worker username"
                    }
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    value={loginForm.password}
                    onChange={(e) =>
                      setLoginForm((p) => ({ ...p, password: e.target.value }))
                    }
                    placeholder="Password"
                  />
                </label>
                <button type="submit">
                  Login as {loginMode === "admin" ? "Admin" : "Worker"}
                </button>
                {loginError && <p className="error-text">{loginError}</p>}
              </form>
            </section>
          )}
        </main>
      </>
    );
  }

  // ------------ RENDER: Dashboard after login ------------
  return (
    <>
      <header className="app-header">
        <h1>BuildEx Labour Management System</h1>
        <p className="tagline">
          Smart Attendance · Skill-Based Payment · Real-Time Construction
          Workforce
        </p>
      </header>
      <main className="container">
        <div className="top-bar">
          <div>
            {isAdmin ? (
              <span>
                Logged in as <strong>Admin {auth.username}</strong>
              </span>
            ) : (
              <span>
                Logged in as&nbsp;
                <strong>
                  {auth.labourId} – {auth.name}
                </strong>
              </span>
            )}
          </div>
          <button type="button" onClick={handleLogout}>
            Logout
          </button>
        </div>

        {/* ADMIN: Labour registration */}
        {isAdmin && (
          <section className="card">
            <h2>Register / Update Labour</h2>
            <p className="card-subtitle">
              First-time registration: assign ID, name and construction skill
              set. Hourly rate is auto-filled but can be edited.
            </p>

            <form onSubmit={handleSaveLabour} className="form-grid">
              <input
                name="labourId"
                placeholder="Labour ID (e.g. L001)"
                value={labourForm.labourId}
                onChange={handleLabourChange}
                required
              />
              <input
                name="name"
                placeholder="Full Name"
                value={labourForm.name}
                onChange={handleLabourChange}
                required
              />
              <select
                name="skill"
                value={labourForm.skill}
                onChange={handleLabourChange}
                required
              >
                <option value="">Select Skill</option>
                {Object.keys(skillRates).map((skill) => (
                  <option key={skill} value={skill}>
                    {skill}
                  </option>
                ))}
              </select>
              <input
                name="hourlyRate"
                type="number"
                min="0"
                placeholder="Hourly Rate (₹/hr)"
                value={labourForm.hourlyRate}
                onChange={handleLabourChange}
              />
              <button type="submit">Save Labour</button>
            </form>

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Labour ID</th>
                    <th>Name</th>
                    <th>Skill</th>
                    <th>Hourly Rate (₹/hr)</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {labours.length === 0 && (
                    <tr>
                      <td colSpan="5" style={{ textAlign: "center" }}>
                        No labour data yet
                      </td>
                    </tr>
                  )}
                  {labours.map((l) => (
                    <tr key={l.labourId}>
                      <td>{l.labourId}</td>
                      <td>{l.name}</td>
                      <td>{l.skill}</td>
                      <td>{l.hourlyRate ?? "-"}</td>
                      <td>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() => handleDeleteLabour(l.labourId)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ADMIN: Worker login registration */}
        {isAdmin && (
          <section className="card">
            <h2>Register Worker Login</h2>
            <p className="card-subtitle">
              Link a worker login account to an existing Labour ID. Worker will
              log in using this username and password.
            </p>
            <form onSubmit={handleRegisterWorker} className="form-grid">
              <input
                name="username"
                placeholder="Worker username"
                value={workerForm.username}
                onChange={(e) =>
                  setWorkerForm((p) => ({ ...p, username: e.target.value }))
                }
                required
              />
              <input
                type="password"
                name="password"
                placeholder="Password"
                value={workerForm.password}
                onChange={(e) =>
                  setWorkerForm((p) => ({ ...p, password: e.target.value }))
                }
                required
              />
              <input
                name="name"
                placeholder="Worker name"
                value={workerForm.name}
                onChange={(e) =>
                  setWorkerForm((p) => ({ ...p, name: e.target.value }))
                }
                required
              />
              <input
                name="labourId"
                placeholder="Labour ID (must match labour record)"
                value={workerForm.labourId}
                onChange={(e) =>
                  setWorkerForm((p) => ({ ...p, labourId: e.target.value }))
                }
                required
              />
              <button type="submit">Create Worker Account</button>
            </form>
          </section>
        )}

        {/* ADMIN: Manual Attendance */}
        {isAdmin && (
          <section className="card">
            <h2>Add Attendance (Manual / Override)</h2>
            <p className="card-subtitle">
              For facial-recognition issues or corrections, admin can manually
              log in/out times and duration.
            </p>

            <form onSubmit={handleSaveAttendance} className="form-grid">
              <select
                onChange={(e) => onSelectLabourForAttendance(e.target.value)}
                defaultValue=""
              >
                <option value="">Select Labour (optional)</option>
                {labours.map((l) => (
                  <option key={l.labourId} value={l.labourId}>
                    {l.labourId} - {l.name}
                  </option>
                ))}
              </select>

              <input
                name="labourId"
                placeholder="Labour ID"
                value={attendanceForm.labourId}
                onChange={handleAttendanceChange}
                required
              />
              <input
                name="name"
                placeholder="Name"
                value={attendanceForm.name}
                onChange={handleAttendanceChange}
                required
              />
              <input
                name="date"
                type="date"
                value={attendanceForm.date}
                onChange={handleAttendanceChange}
                required
              />
              <input
                name="inTime"
                type="time"
                value={attendanceForm.inTime}
                onChange={handleAttendanceChange}
                required
              />
              <input
                name="outTime"
                type="time"
                value={attendanceForm.outTime}
                onChange={handleAttendanceChange}
              />
              <input
                name="durationMinutes"
                type="number"
                min="0"
                placeholder="Duration (minutes, optional)"
                value={attendanceForm.durationMinutes}
                onChange={handleAttendanceChange}
              />
              <button type="submit">Save Attendance</button>
            </form>
          </section>
        )}

        {/* BOTH: Attendance & Payment */}
        <section className="card">
          <h2>Attendance & Payment Records</h2>
          <p className="card-subtitle">
            {isAdmin
              ? "Admin view: all workers' attendance and payments."
              : "Worker view: only your attendance and payment history is visible here."}
          </p>

          {loadingAttendance ? (
            <p>Loading…</p>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Labour ID</th>
                    <th>Name</th>
                    <th>Date</th>
                    <th>In</th>
                    <th>Out</th>
                    <th>Duration (min)</th>
                    <th>Hourly Rate (₹/hr)</th>
                    <th>Pay (₹)</th>
                    {isAdmin && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {visibleRecords.length === 0 && (
                    <tr>
                      <td
                        colSpan={isAdmin ? 9 : 8}
                        style={{ textAlign: "center" }}
                      >
                        No attendance records yet
                      </td>
                    </tr>
                  )}
                  {visibleRecords.map((r) => (
                    <tr key={r.id}>
                      <td>{r.labourId}</td>
                      <td>{r.name}</td>
                      <td>{r.date}</td>
                      <td>{r.inTime}</td>
                      <td>{r.outTime || "-"}</td>
                      <td>{r.durationMinutes ?? "-"}</td>
                      <td>{r.hourlyRate ?? "-"}</td>
                      <td>{r.payAmount ?? "-"}</td>
                      {isAdmin && (
                        <td>
                          <button
                            type="button"
                            className="btn-danger"
                            onClick={() => handleDeleteAttendance(r.id)}
                          >
                            Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </>
  );
}

export default App;
