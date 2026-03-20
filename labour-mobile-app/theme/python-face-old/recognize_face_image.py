import sys
import cv2
import json
import os

def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No image path provided"}))
        return

    img_path = sys.argv[1]
    
    # Paths
    TRAINER_DIR = os.path.join(os.path.dirname(__file__), "trainer")
    MODEL_PATH = os.path.join(TRAINER_DIR, "face_model.xml")
    LABEL_PERSONS_FILE = os.path.join(os.path.dirname(__file__), "label_persons.json")
    
    if not os.path.exists(MODEL_PATH) or not os.path.exists(LABEL_PERSONS_FILE):
        print(json.dumps({"error": "Model not trained yet"}))
        return

    # Load resources
    face_recognizer = cv2.face.LBPHFaceRecognizer_create()
    face_recognizer.read(MODEL_PATH)
    
    face_cascade = cv2.CascadeClassifier(
        cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    )
    
    with open(LABEL_PERSONS_FILE, "r", encoding="utf-8") as f:
        label_persons = json.load(f)

    # Read image
    img = cv2.imread(img_path, cv2.IMREAD_GRAYSCALE)
    if img is None:
        print(json.dumps({"error": "Could not read image"}))
        return

    # Try multiple Haarcascade parameter sets to find faces in mobile images
    # Mobile images may have varying lighting, angle, and resolution
    faces = face_cascade.detectMultiScale(img, scaleFactor=1.1, minNeighbors=3, minSize=(20, 20))
    if len(faces) == 0:
        # Try more permissive params as fallback
        faces = face_cascade.detectMultiScale(img, scaleFactor=1.05, minNeighbors=2, minSize=(15, 15))
    
    results = []
    for (x, y, w, h) in faces:
        face_roi = img[y:y+h, x:x+w]
        label, confidence = face_recognizer.predict(face_roi)
        
        # Lower confidence is BETTER in LBPH (it's a distance metric)
        # Threshold raised to 120 for mobile camera images which may not match perfectly
        str_label = str(label)
        if str_label in label_persons and confidence < 120:
            person = label_persons[str_label]
            results.append({
                "labourId": person["labourId"],
                "name": person["name"],
                "confidence": confidence
            })
        else:
            results.append({
                "labourId": "Unknown",
                "name": "Unknown",
                "confidence": confidence
            })
            
    if len(results) == 0:
         print(json.dumps({"error": "No face detected in image"}))
    else:
        # Sort by best confidence (lowest value)
        results.sort(key=lambda x: x["confidence"])
        print(json.dumps({"match": results[0]}))

if __name__ == "__main__":
    main()
