import cv2
import os
import requests

BACKEND_URL = "http://127.0.0.1:5000"  # backend base URL
DATASET_DIR = "dataset"

# Face detector
face_cascade = cv2.CascadeClassifier(
    cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
)

# List skills used in backend server
SKILL_OPTIONS = [
    "Unskilled Labour / Helper",
    "Mason Helper / Semi-skilled",
    "Mason (Rajmistri)",
    "Carpenter",
    "Steel Fixer / Bar Bender",
    "Electrician (Site)",
    "Plumber (Site)",
    "Painter (Finishing Labour)",
    "Tile / Marble Fitter",
    "Machine Operator",
]


def main():
    labour_id = input("Enter labour ID (e.g., L001): ").strip()
    if not labour_id:
        print("Labour ID required.")
        return

    # ===== 1) CHECK BACKEND IF LABOUR EXISTS (PUBLIC ENDPOINT) =====
    try:
        resp = requests.get(
            f"{BACKEND_URL}/api/public/labour/{labour_id}", timeout=5
        )
        if resp.status_code != 200:
            print("[ERROR] Backend error:", resp.status_code, resp.text)
            return
        data = resp.json()
    except Exception as e:
        print("[ERROR] Cannot communicate with backend:", e)
        return

    # ===== 2) If exists -> DO NOT ask name/skill =====
    if data.get("exists"):
        labour = data["labour"]
        name = labour["name"]
        skill = labour["skill"]
        hourlyRate = labour.get("hourlyRate")
        print(f"[FOUND] Labour exists: {name} | Skill: {skill} | Wage ₹{hourlyRate}/hr")
        print("[INFO] Will only capture more face images for better accuracy.")
    else:
        # ===== 3) New Registration Info =====
        print("[NEW] Labour ID not found. Registering new worker.")
        name = input("Enter worker name: ").strip()
        if not name:
            print("Name is required.")
            return

        print("\nSelect Skill:")
        for i, skill_name in enumerate(SKILL_OPTIONS, start=1):
            print(f"{i}. {skill_name}")

        try:
            skill_index = int(input("Enter choice number: ")) - 1
            skill = SKILL_OPTIONS[skill_index]
        except Exception:
            print("Invalid skill selection!")
            return

        # Let backend decide hourly rate from SKILL_RATES
        payload = {
            "labourId": labour_id,
            "name": name,
            "skill": skill,
            "hourlyRate": None,
        }

        try:
            resp2 = requests.post(
                f"{BACKEND_URL}/api/public/labours", json=payload, timeout=5
            )
            if resp2.status_code not in (200, 201):
                print(
                    "[ERROR] Backend did not accept registration:",
                    resp2.status_code,
                    resp2.text,
                )
                return
            print("[SUCCESS] Worker registered in backend!")
        except Exception as e:
            print("Error registering worker:", e)
            return

    # ===== 4) FACE IMAGE CAPTURE =====
    person_dir = os.path.join(DATASET_DIR, labour_id)
    os.makedirs(person_dir, exist_ok=True)

    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        print("Could not open webcam")
        return

    count = 0
    TARGET_IMAGES = 30

    print("\n[INFO] Starting capture. Look at camera and move slightly.")
    print("[INFO] Press 'q' to quit early.\n")

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        faces = face_cascade.detectMultiScale(gray, 1.3, 5)

        for (x, y, w, h) in faces:
            cv2.rectangle(frame, (x, y), (x + w, y + h), (0, 255, 0), 2)

            face_roi = gray[y:y + h, x:x + w]
            count += 1
            img_path = os.path.join(person_dir, f"{labour_id}_{count}.jpg")
            cv2.imwrite(img_path, face_roi)
            print(f"[CAPTURED] {img_path}")

        cv2.imshow("Register Face - Press q to quit", frame)

        if cv2.waitKey(1) & 0xFF == ord("q"):
            break
        if count >= TARGET_IMAGES:
            print(f"[INFO] Collected {TARGET_IMAGES} images.")
            break

    cap.release()
    cv2.destroyAllWindows()
    print(f"[DONE] Finished capturing for {name} ({labour_id})")


if __name__ == "__main__":
    main()
