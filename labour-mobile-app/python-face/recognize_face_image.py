import os
os.environ['TF_ENABLE_ONEDNN_OPTS'] = '0'

# Robust Monkey-patch for Protobuf 4.x/5.x compatibility with MediaPipe/DeepFace
try:
    from google.protobuf import symbol_database as _symbol_database
    sym_db = _symbol_database.Default()
    if not hasattr(sym_db, 'GetPrototype'):
        sym_db.GetPrototype = sym_db.GetSymbol
        
    from google.protobuf import message_factory as _message_factory
    if not hasattr(_message_factory.MessageFactory, 'GetPrototype'):
        _message_factory.MessageFactory.GetPrototype = _message_factory.MessageFactory.GetSymbol
    
    if not hasattr(_message_factory, 'GetPrototype'):
        _message_factory.GetPrototype = _message_factory.GetSymbol
except Exception:
    pass

import sys
import cv2
import json
import numpy as np
import pickle
import mediapipe as mp
from deepface import DeepFace
import tensorflow as tf

# ===== GPU ACCELERATION CONFIG =====
gpus = tf.config.list_physical_devices('GPU')
if gpus:
    try:
        for gpu in gpus:
            tf.config.experimental.set_memory_growth(gpu, True)
    except RuntimeError as e:
        print(e)

# Increase threshold for mobile images due to angles/lighting (lower number is stricter)
# We use cosine distance, where 0.0 is perfect match. ~0.3 by default. 
# We'll calculate confidence as (1 - distance) * 100
MAX_DISTANCE_NIGHTTIME_MOBILE = 0.5 

def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No image path provided"}))
        return

    img_path = sys.argv[1]
    
    # Paths
    TRAINER_DIR = os.path.join(os.path.dirname(__file__), "trainer")
    MODEL_PATH = os.path.join(TRAINER_DIR, "embeddings.pkl")
    LABEL_PERSONS_FILE = os.path.join(os.path.dirname(__file__), "label_persons.json")
    
    if not os.path.exists(MODEL_PATH) or not os.path.exists(LABEL_PERSONS_FILE):
        print(json.dumps({"error": "Model not trained yet"}))
        return

    # Load trained embeddings
    try:
        with open(MODEL_PATH, "rb") as f:
            model_data = pickle.load(f)
            
        database_embeddings = model_data["embeddings"]
        database_labels = model_data["labels"]
        model_name = model_data["model_name"]
    except Exception as e:
        print(json.dumps({"error": f"Failed to load model data: {e}"}))
        return
        
    # Load labels mapping
    with open(LABEL_PERSONS_FILE, "r", encoding="utf-8") as f:
        label_persons = json.load(f)

    # Read image
    img = cv2.imread(img_path)
    if img is None:
        print(json.dumps({"error": "Could not read image"}))
        return

    # Extract Face using MediaPipe (Google ML Kit Equivalent)
    rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    mp_face_detection = mp.solutions.face_detection
    
    face_images = []
    
    with mp_face_detection.FaceDetection(model_selection=1, min_detection_confidence=0.4) as face_detection:
        results = face_detection.process(rgb_img)

        if not results.detections:
            print(json.dumps({"error": "No face detected in image by MediaPipe"}))
            return
            
        for detection in results.detections:
            bboxC = detection.location_data.relative_bounding_box
            ih, iw, _ = img.shape
            x = int(bboxC.xmin * iw)
            y = int(bboxC.ymin * ih)
            w = int(bboxC.width * iw)
            h = int(bboxC.height * ih)
            
            # Crop padding to match registration
            padding_x = int(w * 0.2)
            padding_y = int(h * 0.2)
            
            x_start = max(0, x - padding_x)
            y_start = max(0, y - padding_y)
            x_end = min(iw, x + w + padding_x)
            y_end = min(ih, y + h + padding_y)
            
            face_img = img[y_start:y_end, x_start:x_end]
            if face_img.size > 0:
                face_images.append(face_img)
                
    if not face_images:
        print(json.dumps({"error": "Could not extract face area"}))
        return
        
    # We will process only the first detected face to simplify
    # If dealing with multiple workers in a shot, change logic here
    face_temp_path = os.path.join(os.path.dirname(__file__), "temp_face.jpg")
    cv2.imwrite(face_temp_path, face_images[0])

    try:
        # Generate embedding for the new face
        embedding_objs = DeepFace.represent(
            face_temp_path, 
            model_name=model_name,
            enforce_detection=False, # We already cropped
            align=True,
            normalization="Facenet2018",
            detector_backend="skip"  # SKIPS a redundant OpenCV face scan to save time!
        )
        
        if not embedding_objs:
            print(json.dumps({"error": "DeepFace failed to compute embeddings"}))
            # Clean up
            if os.path.exists(face_temp_path):
                os.remove(face_temp_path)
            return
            
        target_embedding = np.array(embedding_objs[0]['embedding'])
        
    except Exception as e:
        print(json.dumps({"error": f"Error calculating face embedding: {str(e)}"}))
        # Clean up
        if os.path.exists(face_temp_path):
            os.remove(face_temp_path)
        return
        
    # Clean up temp face immediately
    if os.path.exists(face_temp_path):
        os.remove(face_temp_path)

    # Compare embedding against database using Cosine Distance
    # Cosine distance = 1 - cosine similarity
    best_distance = float('inf')
    best_label = None
    
    for i, db_emb in enumerate(database_embeddings):
        # Calculate cosine distance
        dot_product = np.dot(target_embedding, db_emb)
        norm_a = np.linalg.norm(target_embedding)
        norm_b = np.linalg.norm(db_emb)
        similarity = dot_product / (norm_a * norm_b)
        
        # Clip to ensure valid range due to float precision
        similarity = np.clip(similarity, -1.0, 1.0)
        distance = 1.0 - similarity
        
        if distance < best_distance:
            best_distance = distance
            best_label = database_labels[i]

    # Return result
    if best_label is not None and best_distance < MAX_DISTANCE_NIGHTTIME_MOBILE:
        str_label = str(best_label)
        if str_label in label_persons:
            person = label_persons[str_label]
            # Convert 0.0-0.5 distance into a 100-percentile confidence score for the App UI
            confidence_pct = max(0, min(100, int((1.0 - (best_distance / MAX_DISTANCE_NIGHTTIME_MOBILE)) * 100)))
            
            print(json.dumps({
                "match": {
                    "labourId": person["labourId"],
                    "name": person["name"],
                    "confidence": confidence_pct,
                    "distance": float(best_distance)
                }
            }))
            return

    # No match found within threshold
    print(json.dumps({
        "match": {
            "labourId": "Unknown",
            "name": "Unknown",
            "confidence": 0,
            "distance": float(best_distance) if best_label is not None else 0
        }
    }))

if __name__ == "__main__":
    main()
