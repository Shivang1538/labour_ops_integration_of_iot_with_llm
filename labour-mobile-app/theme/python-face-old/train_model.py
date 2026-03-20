import os
import cv2
import json
import numpy as np
import requests

DATASET_DIR = "dataset"
TRAINER_DIR = "trainer"
MODEL_PATH = os.path.join(TRAINER_DIR, "face_model.xml")
LABEL_PERSONS_FILE = "label_persons.json"  # label -> {labourId, name}
PERSONS_FILE = "persons.json"
BACKEND_URL = "http://127.0.0.1:5000"     # Node backend (public endpoint)


face_recognizer = cv2.face.LBPHFaceRecognizer_create()
face_cascade = cv2.CascadeClassifier(
    cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
)


def load_persons():
    if not os.path.exists(PERSONS_FILE):
        return {}
    with open(PERSONS_FILE, "r", encoding="utf-8") as f:
        try:
            return json.load(f)
        except json.JSONDecodeError:
            return {}


def get_name_from_backend(labour_id):
    """Try to get correct name from backend /api/public/labour/<labourId>."""
    try:
        resp = requests.get(
            f"{BACKEND_URL}/api/public/labour/{labour_id}", timeout=3
        )
        if resp.status_code == 200:
            data = resp.json()
            if data.get("exists") and "labour" in data:
                return data["labour"]["name"]
    except Exception as e:
        print(f"[WARN] Backend name lookup failed for {labour_id}: {e}")
    return None


def main():
    persons_map = load_persons()  # labourId -> name (fallback only)

    faces = []
    labels = []
    label_persons = {}  # label(int) -> {labourId, name}

    current_label = 0

    if not os.path.exists(DATASET_DIR):
        print(f"[ERROR] Dataset folder '{DATASET_DIR}' not found. Run register_person.py first.")
        return

    for labour_id in os.listdir(DATASET_DIR):
        person_dir = os.path.join(DATASET_DIR, labour_id)
        if not os.path.isdir(person_dir):
            continue

        # 1) Try backend for correct name
        name = get_name_from_backend(labour_id)

        # 2) If backend didn't respond / not found, use persons.json
        if not name:
            name = persons_map.get(labour_id)

        # 3) Final fallback: use labourId itself
        if not name:
            name = labour_id

        print(f"[INFO] Adding {labour_id} - {name} to training set with label {current_label}")

        for file_name in os.listdir(person_dir):
            if not file_name.lower().endswith((".jpg", ".jpeg", ".png")):
                continue

            img_path = os.path.join(person_dir, file_name)
            img = cv2.imread(img_path, cv2.IMREAD_GRAYSCALE)
            if img is None:
                continue

            detected = face_cascade.detectMultiScale(img, scaleFactor=1.1, minNeighbors=3, minSize=(20, 20))
            if len(detected) == 0:
                # Try more permissive params as fallback for mobile photos
                detected = face_cascade.detectMultiScale(img, scaleFactor=1.05, minNeighbors=2, minSize=(15, 15))
            if len(detected) == 0:
                continue

            (x, y, w, h) = detected[0]
            face_roi = img[y:y + h, x:x + w]

            faces.append(face_roi)
            labels.append(current_label)

        label_persons[current_label] = {"labourId": labour_id, "name": name}
        current_label += 1

    if len(faces) == 0:
        print("No faces found in dataset. Run register_person.py first.")
        return

    print("[INFO] Training model with", len(faces), "face images.")
    face_recognizer.train(faces, np.array(labels))

    os.makedirs(TRAINER_DIR, exist_ok=True)
    face_recognizer.write(MODEL_PATH)
    print("[INFO] Saved trained model to", MODEL_PATH)

    with open(LABEL_PERSONS_FILE, "w", encoding="utf-8") as f:
        json.dump(label_persons, f, indent=2, ensure_ascii=False)
    print("[INFO] Saved label->person mapping to", LABEL_PERSONS_FILE)


if __name__ == "__main__":
    main()
