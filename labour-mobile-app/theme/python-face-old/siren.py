import cv2
from ultralytics import YOLO
import os
import time
import winsound
import threading

# ================= CONFIG =================
MODEL_PATH = "helmet_model.pt"
SIREN_PATH = "sounds_warble.wav"

CONF_THRESHOLD = 0.65           # stricter confidence
NO_HELMET_DURATION = 10.0        # seconds helmet must be absent
SIREN_COOLDOWN = 5.0            # seconds between siren sounds

HELMET_CLASS_NAMES = ["helmet", "hardhat"]
# =========================================

# Load YOLO model
model = YOLO(MODEL_PATH)

# Open camera
cap = cv2.VideoCapture(0)
if not cap.isOpened():
    print("[ERROR] Camera not accessible")
    exit(1)

# Siren state tracking
siren_playing = False
last_helmet_time = time.time()
last_siren_time = 0

def play_siren():
    global siren_playing
    if not siren_playing:
        siren_playing = True
        winsound.PlaySound(SIREN_PATH, winsound.SND_FILENAME)
        siren_playing = False

print("[INFO] Helmet detection started. Press Q to exit.")

while True:
    ret, frame = cap.read()
    if not ret:
        break

    current_time = time.time()
    helmet_detected = False

    # YOLO inference
    results = model.predict(
        source=frame,
        conf=CONF_THRESHOLD,
        device="cpu",
        verbose=False
    )

    detections = results[0]

    if detections.boxes is not None:
        for box in detections.boxes:
            cls_id = int(box.cls[0].item())
            cls_name = detections.names[cls_id].lower()
            conf = float(box.conf[0].item())

            x1, y1, x2, y2 = map(int, box.xyxy[0])

            if any(h in cls_name for h in HELMET_CLASS_NAMES):
                helmet_detected = True
                last_helmet_time = current_time
                color = (0, 255, 0)
                label = f"Helmet Detected ({conf*100:.1f}%)"
            else:
                color = (0, 0, 255)
                label = f"Helmet NOT Detected ({conf*100:.1f}%)"

            cv2.rectangle(frame, (x1, y1), (x2, y2), color, 3)
            cv2.putText(
                frame,
                label,
                (x1, y1 - 10),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                color,
                2,
            )

    # 🚨 SAFETY VIOLATION LOGIC
    if not helmet_detected:
        elapsed = current_time - last_helmet_time

        if elapsed > NO_HELMET_DURATION:
            cv2.putText(
                frame,
                "⚠ SAFETY VIOLATION: WEAR HELMET",
                (20, 40),
                cv2.FONT_HERSHEY_SIMPLEX,
                1,
                (0, 0, 255),
                3,
            )

            if current_time - last_siren_time > SIREN_COOLDOWN:
                last_siren_time = current_time
                threading.Thread(target=play_siren, daemon=True).start()

    else:
        cv2.putText(
            frame,
            "✔ SAFETY OK",
            (20, 40),
            cv2.FONT_HERSHEY_SIMPLEX,
            1,
            (0, 255, 0),
            3,
        )

    cv2.imshow("Helmet Safety Monitoring", frame)

    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

cap.release()
cv2.destroyAllWindows()
