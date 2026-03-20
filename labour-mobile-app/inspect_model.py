import tensorflow as tf
import os

model_path = r'c:\labour-mobile-app\assets\helmet_model.tflite'

if not os.path.exists(model_path):
    # Try alternate path
    model_path = r'c:\labour-mobile-app\app\assets\helmet_model.tflite'

try:
    interpreter = tf.lite.Interpreter(model_path=model_path)
    interpreter.allocate_tensors()

    print("--- Model Input Details ---")
    for input_detail in interpreter.get_input_details():
        print(input_detail)

    print("\n--- Model Output Details ---")
    for output_detail in interpreter.get_output_details():
        print(output_detail)
except Exception as e:
    print(f"Error: {e}")
