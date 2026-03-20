import os
os.environ['TF_ENABLE_ONEDNN_OPTS'] = '0'

# Robust Monkey-patch for Protobuf 4.x/5.x compatibility with MediaPipe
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
import mediapipe as mp

def main():
    if len(sys.argv) < 3:
        print(json.dumps({"error": "Missing parameters"}))
        return

    labour_id = sys.argv[1]
    img_path = sys.argv[2]

    # Validate inputs
    if not os.path.exists(img_path):
        print(json.dumps({"error": f"Image file not found: {img_path}"}))
        return

    # Create dataset directory
    dataset_dir = os.path.join(os.path.dirname(__file__), "dataset", labour_id)
    os.makedirs(dataset_dir, exist_ok=True)

    # Count existing images for this labourId
    existing_files = [f for f in os.listdir(dataset_dir) if f.startswith("face_") and f.endswith(".jpg")]
    count = len(existing_files)

    if count >= 20:
        print(json.dumps({"error": "Maximum 20 face samples already collected"}))
        return

    # Initialize MediaPipe Face Detection
    mp_face_detection = mp.solutions.face_detection
    
    # Read image
    img = cv2.imread(img_path)
    if img is None:
        print(json.dumps({"error": "Could not read image"}))
        return

    # Convert the BGR image to RGB (MediaPipe requires RGB)
    rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    
    # Detect faces
    with mp_face_detection.FaceDetection(model_selection=1, min_detection_confidence=0.5) as face_detection:
        results = face_detection.process(rgb_img)

        # Process results
        if not results.detections:
            print(json.dumps({"error": "No face detected in image. Please ensure good lighting and face the camera directly."}))
            return
            
        if len(results.detections) > 1:
            print(json.dumps({"error": "Multiple faces detected. Please ensure only one person is in the frame."}))
            return
            
        # Get the first (and only) face
        detection = results.detections[0]
        bboxC = detection.location_data.relative_bounding_box
        ih, iw, _ = img.shape
        x = int(bboxC.xmin * iw)
        y = int(bboxC.ymin * ih)
        w = int(bboxC.width * iw)
        h = int(bboxC.height * ih)
        
        # Add some padding to the bounding box (20% on each side)
        padding_x = int(w * 0.2)
        padding_y = int(h * 0.2)
        
        x_start = max(0, x - padding_x)
        y_start = max(0, y - padding_y)
        x_end = min(iw, x + w + padding_x)
        y_end = min(ih, y + h + padding_y)
        
        face_img = img[y_start:y_end, x_start:x_end]
        
        # Ensure the extracted face has some area
        if face_img.size == 0:
            print(json.dumps({"error": "Failed to extract face region. Bounding box invalid."}))
            return

        # Save face image
        out_path = os.path.join(dataset_dir, f"face_{count + 1}.jpg")
        cv2.imwrite(out_path, face_img)
        
        print(json.dumps({
            "success": True, 
            "message": f"Saved sample {count + 1}/20",
            "samples": count + 1,
            "required": 20
        }))

if __name__ == "__main__":
    main()
