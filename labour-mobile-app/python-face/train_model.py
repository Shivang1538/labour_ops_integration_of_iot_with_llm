import os
import json
import numpy as np
import requests
import pickle
import traceback
from deepface import DeepFace
import tensorflow as tf
os.environ['TF_ENABLE_ONEDNN_OPTS'] = '0'

# Robust Monkey-patch for Protobuf 4.x/5.x compatibility with MediaPipe/DeepFace
try:
    from google.protobuf import symbol_database as _symbol_database
    sym_db = _symbol_database.Default()
    if not hasattr(sym_db, 'GetPrototype'):
        sym_db.GetPrototype = sym_db.GetSymbol
        
    from google.protobuf import message_factory as _message_factory
    # Patch the class
    if not hasattr(_message_factory.MessageFactory, 'GetPrototype'):
        _message_factory.MessageFactory.GetPrototype = _message_factory.MessageFactory.GetSymbol
    
    # Patch the module-level instance if it exists
    if not hasattr(_message_factory, 'GetPrototype'):
        _message_factory.GetPrototype = _message_factory.GetSymbol
except Exception:
    pass

# ===== GPU ACCELERATION CONFIG =====
gpus = tf.config.list_physical_devices('GPU')
if gpus:
    try:
        for gpu in gpus:
            tf.config.experimental.set_memory_growth(gpu, True)
    except RuntimeError as e:
        print(e)

DATASET_DIR = os.path.join(os.path.dirname(__file__), "dataset")
TRAINER_DIR = os.path.join(os.path.dirname(__file__), "trainer")
MODEL_PATH = os.path.join(TRAINER_DIR, "embeddings.pkl")
LABEL_PERSONS_FILE = os.path.join(os.path.dirname(__file__), "label_persons.json")
PERSONS_FILE = os.path.join(os.path.dirname(__file__), "persons.json")
BACKEND_URL = "http://127.0.0.1:5000"     # Node backend (public endpoint)

# We use Facenet512 natively in DeepFace for high accuracy mobile face recognition
RECOGNIZER_MODEL_NAME = "Facenet512"
CACHE_FILE = os.path.join(TRAINER_DIR, "embeddings_cache.pkl")

def load_cache():
    if not os.path.exists(CACHE_FILE):
        return {}
    try:
        with open(CACHE_FILE, "rb") as f:
            return pickle.load(f)
    except Exception:
        return {}

def save_cache(cache_data):
    os.makedirs(TRAINER_DIR, exist_ok=True)
    with open(CACHE_FILE, "wb") as f:
        pickle.dump(cache_data, f)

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
    embedding_cache = load_cache()
    new_cache = {}

    database_embeddings = []
    database_labels = []
    label_persons = {}  # label(int) -> {labourId, name}

    current_label = 0

    if not os.path.exists(DATASET_DIR):
        print(f"[ERROR] Dataset folder '{DATASET_DIR}' not found. Run register_person.py first.")
        return

    # Deepface configuration for generating embeddings
    kwargs = {
        "model_name": RECOGNIZER_MODEL_NAME,
        "enforce_detection": False, # Relaxed for training to handle blurry/angled shots
        "align": True,
        "normalization": "Facenet2018",
        "detector_backend": "mediapipe" 
    }

    for labour_id in os.listdir(DATASET_DIR):
        person_dir = os.path.join(DATASET_DIR, labour_id)
        if not os.path.isdir(person_dir):
            continue

        name = get_name_from_backend(labour_id)
        if not name:
            name = persons_map.get(labour_id)
        if not name:
            name = labour_id

        print(f"[INFO] Processing {labour_id} - {name}...")
        
        person_embeddings = []

        for file_name in os.listdir(person_dir):
            if not file_name.lower().endswith((".jpg", ".jpeg", ".png")):
                continue

            img_path = os.path.normpath(os.path.join(person_dir, file_name))
            mtime = os.path.getmtime(img_path)

            # Check Cache
            if img_path in embedding_cache and embedding_cache[img_path]["mtime"] == mtime:
                person_embeddings.append(embedding_cache[img_path]["embedding"])
                new_cache[img_path] = embedding_cache[img_path]
                continue
            
            try:
                # Generate embedding directly from the raw image
                print(f"  [AI] Extracting features: {file_name}")
                try:
                    embedding_objs = DeepFace.represent(img_path, **kwargs)
                except Exception:
                    kwargs["detector_backend"] = "opencv"
                    embedding_objs = DeepFace.represent(img_path, **kwargs)
                    kwargs["detector_backend"] = "mediapipe" # Reset for next image
                
                if embedding_objs and len(embedding_objs) > 0:
                    embedding = embedding_objs[0]['embedding']
                    person_embeddings.append(embedding)
                    new_cache[img_path] = {"embedding": embedding, "mtime": mtime}
            except Exception as e:
                print(f"[ERROR] Failed to process {img_path}: {e}")
                continue

        if not person_embeddings:
            print(f"[WARN] No valid embeddings generated for {labour_id}")
            continue
            
        # Average the embeddings for this person to create a master reference vector
        mean_embedding = np.mean(person_embeddings, axis=0)
        
        database_embeddings.append(mean_embedding)
        database_labels.append(current_label)

        label_persons[current_label] = {"labourId": labour_id, "name": name}
        current_label += 1

    if not database_embeddings:
        print("No faces could be processed. Run register_person.py first.")
        return

    # Cleanup and Save
    save_cache(new_cache)

    print(f"[INFO] Saving embeddings for {len(database_embeddings)} people.")
    os.makedirs(TRAINER_DIR, exist_ok=True)
    
    # Save embeddings to pickle file
    model_data = {
        "embeddings": np.array(database_embeddings),
        "labels": np.array(database_labels),
        "model_name": RECOGNIZER_MODEL_NAME
    }
    
    with open(MODEL_PATH, "wb") as f:
        pickle.dump(model_data, f)
        
    print("[INFO] Saved trained model to", MODEL_PATH)

    with open(LABEL_PERSONS_FILE, "w", encoding="utf-8") as f:
        json.dump(label_persons, f, indent=2, ensure_ascii=False)
    print("[INFO] Saved label->person mapping to", LABEL_PERSONS_FILE)


if __name__ == "__main__":
    main()
