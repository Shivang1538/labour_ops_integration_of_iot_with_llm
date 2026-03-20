import cv2
import json
import os
import requests
from datetime import datetime
from helmet_detector import is_wearing_helmet

# ---------- CONFIG ----------
TRAINER_DIR = "trainer"
MODEL_PATH = os.path.join(TRAINER_DIR, "face_model.xml")
LABEL_PERSONS_FILE = "label_persons.json"
BACKEND_URL = "http://127.0.0.1:5000"   # Node backend

THRESHOLD = 80  # LBPH confidence threshold (lower = stricter)

# ---------- LOAD MODEL + LABELS ----------
if not os.path.exists(MODEL_PATH):
    print(f"[ERROR] Model file not found at {MODEL_PATH}. Run train_model.py first.")
    exit(1)

if not os.path.exists(LABEL_PERSONS_FILE):
    print(f"[ERROR] Label mapping file not found at {LABEL_PERSONS_FILE}.")
    exit(1)

face_recognizer = cv2.face.LBPHFaceRecognizer_create()
face_recognizer.read(MODEL_PATH)

with open(LABEL_PERSONS_FILE, "r", encoding="utf-8") as f:
    label_persons = json.load(f)

# keys in JSON are strings, convert to int
label_persons = {int(k): v for k, v in label_persons.items()}

face_cascade = cv2.CascadeClassifier(
    cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
)

print("[INFO] Loaded persons:", label_persons)

# ---------- NAME LOOKUP FROM BACKEND ----------
name_cache = {}  # labourId -> real name

def get_real_name(labour_id, fallback_name=None):
    if labour_id in name_cache:
        return name_cache[labour_id]
    try:
        r = requests.get(f"{BACKEND_URL}/api/public/labour/{labour_id}", timeout=3)
        if r.status_code == 200:
            data = r.json()
            if data.get("exists") and "labour" in data:
                real_name = data["labour"]["name"]
                name_cache[labour_id] = real_name
                return real_name
    except Exception as e:
        print("[WARN] Could not fetch name from backend:", e)
    real_name = fallback_name if fallback_name else labour_id
    name_cache[labour_id] = real_name
    return real_name

# ---------- CHOOSE MODE ----------
mode = input("Mode (in/out): ").strip().lower()
if mode not in ("in", "out"):
    print("Invalid mode. Use 'in' or 'out'.")
    exit(1)

print(f"[INFO] Running in '{mode}' mode with helmet check.")
print("[INFO] Press 'q' to quit.")
print("[INFO] Attendance will be sent ONCE when known face + helmet detected.")

# ---------- BACKEND CALL HELPERS ----------
def send_checkin(labour_id, name):
    now = datetime.now()
    payload = {
        "labourId": labour_id,
        "name": name,
        "date": now.date().isoformat(),
        "inTime": now.strftime("%H:%M"),
    }
    try:
        r = requests.post(f"{BACKEND_URL}/api/attendance/checkin", json=payload, timeout=5)
        print("[CHECK-IN]:", payload, "->", r.status_code, r.text)
    except Exception as e:
        print("[ERROR] check-in failed:", e)

def send_checkout(labour_id, name):
    now = datetime.now()
    payload = {
        "labourId": labour_id,
        "date": now.date().isoformat(),
        "outTime": now.strftime("%H:%M"),
    }
    try:
        r = requests.post(f"{BACKEND_URL}/api/attendance/checkout", json=payload, timeout=5)
        print("[CHECK-OUT]:", payload, "->", r.status_code, r.text)
    except Exception as e:
        print("[ERROR] check-out failed:", e)

# ---------- OPEN CAMERA ----------
cap = cv2.VideoCapture(0)
if not cap.isOpened():
    print("[ERROR] Could not open webcam")
    exit(1)

event_sent = False
last_text = "Waiting for face + helmet..."

while True:
    ret, frame = cap.read()
    if not ret:
        print("[ERROR] Failed to read from camera")
        break

    # 1) HELMET DETECTION
    helmet_ok, helmet_frame = is_wearing_helmet(frame)

    display_frame = helmet_frame.copy()

    if not helmet_ok:
        # show warning & skip face recognition
        cv2.putText(
            display_frame,
            "NO HELMET - ATTENDANCE BLOCKED",
            (20, 40),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.8,
            (0, 0, 255),
            2,
        )
        cv2.imshow("Attendance Camera", display_frame)

        if cv2.waitKey(1) & 0xFF == ord("q"):
            break
        continue

    # If helmet OK, show green status on top
    cv2.putText(
        display_frame,
        "HELMET OK - PROCEEDING TO FACE CHECK",
        (20, 40),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.7,
        (0, 255, 0),
        2,
    )

    # 2) FACE DETECTION + RECOGNITION
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    faces = face_cascade.detectMultiScale(gray, scaleFactor=1.3, minNeighbors=5)

    if len(faces) == 0:
        cv2.putText(
            display_frame,
            last_text,
            (20, 80),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            (0, 255, 255),
            2,
        )
    else:
        for (x, y, w, h) in faces:
            face_roi = gray[y:y + h, x:x + w]
            label, confidence = face_recognizer.predict(face_roi)

            if confidence < THRESHOLD and label in label_persons:
                info = label_persons[label]
                labour_id = info["labourId"]
                fallback_name = info.get("name", labour_id)
                name = get_real_name(labour_id, fallback_name)

                text = f"{labour_id} - {name} (conf {confidence:.1f})"

                if not event_sent:
                    if mode == "in":
                        send_checkin(labour_id, name)
                    else:
                        send_checkout(labour_id, name)
                    event_sent = True
                    print("[INFO] Attendance event sent for", labour_id, "-", name)

                last_text = text
            else:
                text = "Unknown"
                last_text = text

            # draw bounding box & label on display_frame
            cv2.rectangle(display_frame, (x, y), (x + w, y + h), (0, 255, 0), 2)
            cv2.rectangle(display_frame, (x, y - 25), (x + w, y), (0, 255, 0), cv2.FILLED)
            cv2.putText(
                display_frame,
                text,
                (x + 3, y - 7),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.5,
                (0, 0, 0),
                1,
            )

    cv2.imshow("Attendance Camera", display_frame)

    if cv2.waitKey(1) & 0xFF == ord("q"):
        print("[INFO] Quit by user.")
        break

cap.release()
cv2.destroyAllWindows()
