# helmet_detector.py
import cv2
from ultralytics import YOLO

MODEL_PATH = "helmet_model.pt"   # change if your file name is different

# load once
model = YOLO(MODEL_PATH)

# class names that count as "helmet present"
HELMET_KEYWORDS = ["helmet", "hardhat"]  # adjust based on your data.yaml

def is_wearing_helmet(frame, conf_threshold=0.4):
    """
    Returns:
      (helmet_found: bool, annotated_frame)
    """
    results = model.predict(source=frame, conf=conf_threshold, device="cpu", verbose=False)
    det = results[0]

    annotated = frame.copy()
    helmet_found = False

    if det.boxes is None or len(det.boxes) == 0:
        return False, annotated

    names = det.names if isinstance(det.names, dict) else {i: str(i) for i in range(len(det.names))}

    for box in det.boxes:
        x1, y1, x2, y2 = box.xyxy[0].tolist()
        conf = float(box.conf[0].item())
        cls_id = int(box.cls[0].item())
        cls_name = names.get(cls_id, str(cls_id))

        x1, y1, x2, y2 = int(x1), int(y1), int(x2), int(y2)

        is_helmet_cls = any(k in cls_name.lower() for k in HELMET_KEYWORDS)

        color = (0, 255, 0) if is_helmet_cls else (0, 0, 255)
        label = f"{cls_name} {conf:.2f}"

        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)
        cv2.putText(
            annotated,
            label,
            (x1, y1 - 8),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.5,
            color,
            1,
        )

        if is_helmet_cls:
            helmet_found = True

    return helmet_found, annotated
