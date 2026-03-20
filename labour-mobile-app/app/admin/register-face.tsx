import { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from "react-native";
import { Camera, useCameraDevice, useFrameProcessor } from "react-native-vision-camera";
import { useLocalSearchParams, useRouter } from "expo-router";
import axios from "axios";
import { getBaseUrl } from "../../services/api";
import { COLORS } from "../../theme/colors";

export default function RegisterFace() {
  const { labourId } = useLocalSearchParams();
  const router = useRouter();
  
  const [cameraPosition, setCameraPosition] = useState<'front' | 'back'>('front');
  const device = useCameraDevice(cameraPosition);
  const camera = useRef<Camera>(null);
  
  const [hasPermission, setHasPermission] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturedCount, setCapturedCount] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  const TARGET_IMAGES = 40;

  useEffect(() => {
    (async () => {
      const status = await Camera.requestCameraPermission();
      setHasPermission(status === "granted");
    })();
  }, []);

  const captureFaceSamples = async () => {
    if (!camera.current || isCapturing) return;

    setIsCapturing(true);
    setCapturedCount(0);
    setStatusMessage("Capturing faces... please move your head slightly.");

    const photoPaths: string[] = [];

    for (let i = 0; i < TARGET_IMAGES; i++) {
        try {
            // Give hardware a moment to stabilize between bursts
            await new Promise(resolve => setTimeout(resolve, 80));
            const photo = await camera.current.takePhoto({
                flash: "off",
            });
            photoPaths.push(photo.path);
            setCapturedCount((prev) => prev + 1);
            // small delay to let them move slightly
            await new Promise((r) => setTimeout(r, 120));
        } catch (e) {
            console.error("Capture error:", e);
        }
    }

    setIsCapturing(false);
    setStatusMessage(`Captured ${photoPaths.length} images. Syncing with server...`);
    setIsUploading(true);

    try {
        const CHUNK_SIZE = 5;
        for (let i = 0; i < photoPaths.length; i += CHUNK_SIZE) {
            const chunk = photoPaths.slice(i, i + CHUNK_SIZE);
            const isLastChunk = (i + CHUNK_SIZE) >= photoPaths.length;
            
            const formData = new FormData();
            chunk.forEach((path, index) => {
                formData.append("images", {
                    uri: path.startsWith("file://") ? path : `file://${path}`,
                    type: "image/jpeg",
                    name: `batch_${i}_${index}.jpg`,
                } as any);
            });

            setStatusMessage(`Uploading: ${Math.min(i + CHUNK_SIZE, photoPaths.length)} / ${photoPaths.length}...`);

            const baseUrl = getBaseUrl();
            const response = await fetch(`${baseUrl}/api/public/upload-faces/${labourId}?train=${isLastChunk}`, {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                throw new Error("Batch upload failed");
            }
        }

        setStatusMessage("Registration successful! AI is ready.");
        setTimeout(() => {
            router.back();
        }, 2000);

    } catch (e: any) {
        console.error("Upload error:", e);
        setStatusMessage(`Upload Failed: Connection issue.`);
        setIsUploading(false);
    }
  };

  if (!hasPermission) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>No camera permission.</Text>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>No camera device found.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Camera
        ref={camera}
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={!isUploading}
        photo={true}
      />
      
      <View style={styles.header}>
          <TouchableOpacity 
            style={styles.flipButton} 
            onPress={() => setCameraPosition(p => p === 'front' ? 'back' : 'front')}
          >
            <Text style={styles.flipButtonText}>Flip Camera</Text>
          </TouchableOpacity>
      </View>

      <View style={styles.overlay}>
         <View style={styles.frameBox} />
      </View>

      <View style={styles.footer}>
        <Text style={styles.title}>Register Face: {labourId}</Text>
        <Text style={styles.subtitle}>{statusMessage || "Align face in the center."}</Text>

        {!isCapturing && !isUploading && (
          <TouchableOpacity style={styles.captureBtn} onPress={captureFaceSamples}>
            <Text style={styles.captureText}>START CAPTURE (30 IMAGES)</Text>
          </TouchableOpacity>
        )}

        {isCapturing && (
          <View style={styles.progressContainer}>
            <Text style={styles.progressText}>{capturedCount} / {TARGET_IMAGES}</Text>
            <ActivityIndicator size="small" color="#fff" />
          </View>
        )}

        {isUploading && (
          <View style={styles.progressContainer}>
            <ActivityIndicator size="large" color="#fff" />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  header: {
      position: "absolute",
      top: 50,
      right: 20,
      zIndex: 10,
  },
  flipButton: {
      backgroundColor: "rgba(255,255,255,0.2)",
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.4)",
  },
  flipButtonText: { color: "#fff", fontWeight: "600" },
  errorText: { color: "#fff", textAlign: "center", marginTop: 50 },
  overlay: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: "center",
      alignItems: "center",
  },
  frameBox: {
      width: 250,
      height: 250,
      borderWidth: 2,
      borderColor: COLORS.primary,
      borderRadius: 16,
      backgroundColor: "transparent",
  },
  footer: {
      position: "absolute",
      bottom: 0,
      width: "100%",
      backgroundColor: "rgba(0,0,0,0.8)",
      padding: 30,
      borderTopLeftRadius: 30,
      borderTopRightRadius: 30,
      alignItems: "center",
  },
  title: { color: "#fff", fontSize: 22, fontWeight: "bold" },
  subtitle: { color: COLORS.subText, fontSize: 14, marginVertical: 10, textAlign: "center" },
  captureBtn: {
      backgroundColor: COLORS.primary,
      paddingVertical: 16,
      paddingHorizontal: 30,
      borderRadius: 50,
      marginTop: 10,
  },
  captureText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
  progressContainer: { alignItems: "center", marginTop: 10 },
  progressText: { color: "#fff", fontSize: 18, fontWeight: "bold", marginBottom: 10 },
});
