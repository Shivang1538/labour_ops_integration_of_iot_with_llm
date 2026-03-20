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

from flask import Flask, request, jsonify
import sys
import cv2
import json
import numpy as np
import pickle
from deepface import DeepFace
import tensorflow as tf
import traceback
import io
import time

# ===== GPU ACCELERATION CONFIG =====
gpus = tf.config.list_physical_devices('GPU')
if gpus:
    try:
        for gpu in gpus:
            tf.config.experimental.set_memory_growth(gpu, True)
        print(f"[INFO] GPU Detected: {gpus}")
    except RuntimeError as e:
        print(e)
        
app = Flask(__name__)

# Distance Threshold (lower is stricter)
MAX_DISTANCE_MOBILE = 0.6

# Paths
TRAINER_DIR = os.path.join(os.path.dirname(__file__), "trainer")
MODEL_PATH = os.path.join(TRAINER_DIR, "embeddings.pkl")
LABEL_PERSONS_FILE = os.path.join(os.path.dirname(__file__), "label_persons.json")

# Global State
database_embeddings = None
database_embeddings_norm = None # Pre-calculated for speed
database_labels = None
model_name = None
label_persons = None

def load_models():
    """Loads the heavy face embeddings into memory on server boot."""
    global database_embeddings, database_embeddings_norm, database_labels, model_name, label_persons
    
    if not os.path.exists(MODEL_PATH) or not os.path.exists(LABEL_PERSONS_FILE):
        print("[WARNING] Model not trained yet. Face recognition will fail.", flush=True)
        return False
        
    try:
        with open(MODEL_PATH, "rb") as f:
            model_data = pickle.load(f)
            
        database_embeddings = np.array(model_data["embeddings"])
        database_labels = np.array(model_data["labels"])
        model_name = model_data["model_name"]
        
        # PRE-CALCULATE NORMS: This makes matching near-instant
        database_embeddings_norm = np.linalg.norm(database_embeddings, axis=1)
        
    except Exception as e:
        print(f"[ERROR] Failed to load model data: {e}", flush=True)
        return False
        
    try:
        with open(LABEL_PERSONS_FILE, "r", encoding="utf-8") as f:
            label_persons = json.load(f)
    except Exception as e:
        print(f"[ERROR] Failed to load labels: {e}", flush=True)
        return False
        
    print(f"[SUCCESS] Model: {model_name} | Entries: {len(database_labels)}", flush=True)
    
    # Warm up GPU
    try:
        dummy_img = np.zeros((224, 224, 3), dtype=np.uint8)
        DeepFace.represent(dummy_img, model_name=model_name, enforce_detection=False, align=False, detector_backend="skip")
        print("[SUCCESS] DeepFace GPU Warm-up complete.", flush=True)
    except Exception:
        pass
        
    return True

# INITIAL LOAD
load_models()

@app.route('/reload', methods=['POST'])
def reload_model():
    success = load_models()
    return jsonify({"success": success})

@app.route('/recognize', methods=['POST'])
def recognize():
    global database_embeddings, database_embeddings_norm, database_labels, model_name, label_persons
    start_total = time.time()
    
    if database_embeddings is None:
        if not load_models():
            return jsonify({"error": "No model loaded"}), 400
            
    if 'image' not in request.files:
        return jsonify({"error": "No image"}), 400
        
    try:
        # Load image into memory directly (No Disk IO!)
        t0 = time.time()
        file = request.files['image']
        img_bytes = file.read()
        nparr = np.frombuffer(img_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        t_io = time.time() - t0
        
        if img is None:
            return jsonify({"error": "Invalid image data"}), 400

        # Optimization: Resize for "Ultra-Fast" detection
        h, w = img.shape[:2]
        max_dim = 480 # Dropped from 1024 for "Instant" speed
        if max(h, w) > max_dim:
            scale = max_dim / max(h, w)
            img_small = cv2.resize(img, (int(w * scale), int(h * scale)))
        else:
            img_small = img

        # Detection & Extraction strategy
        t1 = time.time()
        face_objs = []
        
        # Try different backends and resolutions
        for target in [img_small, img]:
            for backend in ["mediapipe", "opencv"]:
                try:
                    # We use enforce_detection=False here because worker helmets 
                    # often clip the forehead, confusing standard detectors.
                    face_objs = DeepFace.extract_faces(
                        img_path=target,
                        detector_backend=backend,
                        enforce_detection=False, 
                        align=True
                    )
                    if face_objs: break
                except Exception:
                    continue
            if face_objs: break

        if not face_objs:
            return jsonify({"error": "No face detected"}), 400

        t_detect = time.time() - t1
            
        # Get processed face array from memory
        face_img = face_objs[0]["face"]

        # Generate embedding (Memory-based)
        t2 = time.time()
        embedding_objs = DeepFace.represent(
            img_path=face_img, 
            model_name=model_name,
            enforce_detection=False,
            align=True,
            normalization="Facenet2018",
            detector_backend="skip"
        )
        t_embed = time.time() - t2
        
        if not embedding_objs:
             return jsonify({"error": "Embedding failure"}), 500
                
        target_embedding = np.array(embedding_objs[0]['embedding'])
        
        # VECTORIZED MATCHING (Pre-normalized for speed)
        t3 = time.time()
        # database_embeddings (N, 512), target_embedding (512,)
        dot_product = np.dot(database_embeddings, target_embedding)
        norm_b = np.linalg.norm(target_embedding)
        
        # Use pre-calculated norms for massive speedup
        similarities = dot_product / (database_embeddings_norm * norm_b)
        
        similarities = np.clip(similarities, -1.0, 1.0)
        distances = 1.0 - similarities
        
        best_idx = np.argmin(distances)
        best_distance = distances[best_idx]
        best_label = str(database_labels[best_idx])
        t_match = time.time() - t3

        total_time = time.time() - start_total
        
        person_name = "Unknown"
        if best_label in label_persons:
            person_name = label_persons[best_label]["name"]

        print(f"[RECOGNIZE] Match: {person_name} | Dist: {best_distance:.4f} | Time: {total_time:.3f}s", flush=True)

        # Return result
        if best_distance < MAX_DISTANCE_MOBILE:
            if best_label in label_persons:
                person = label_persons[best_label]
                confidence = max(0, min(100, int((1.0 - (best_distance / MAX_DISTANCE_MOBILE)) * 100)))
                
                return jsonify({
                    "match": {
                        "labourId": person["labourId"],
                        "name": person["name"],
                        "confidence": confidence,
                        "distance": float(best_distance),
                        "speed": f"{total_time:.3f}s"
                    }
                })

        return jsonify({
            "match": {
                "labourId": "Unknown",
                "name": "Unknown",
                "confidence": 0,
                "distance": float(best_distance),
                "speed": f"{total_time:.3f}s"
            }
        })
        
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5001)
