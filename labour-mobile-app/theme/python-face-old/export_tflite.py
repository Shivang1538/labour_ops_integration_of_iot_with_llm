from ultralytics import YOLO

# Load the YOLO model
model = YOLO('helmet_model.pt')

# Export the model to TFLite format
model.export(format='tflite')

print("Model exported to TFLite format.")
