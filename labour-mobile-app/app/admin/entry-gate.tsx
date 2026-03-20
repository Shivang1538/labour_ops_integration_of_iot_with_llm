import { useEffect, useState, useRef, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from "react-native";
import { Camera, useCameraDevice, useFrameProcessor } from "react-native-vision-camera";
import { useResizePlugin } from "vision-camera-resize-plugin";
import { useTensorflowModel } from "react-native-fast-tflite";
import { useSharedValue } from "react-native-reanimated";
import { useRouter } from "expo-router";
import axios from "axios";
import { getBaseUrl } from "../../services/api";
import { COLORS } from "../../theme/colors";
import { Worklets } from "react-native-worklets-core";

export default function EntryGate() {
  const router = useRouter();
  const [cameraPosition, setCameraPosition] = useState<'front' | 'back'>('front');
  const device = useCameraDevice(cameraPosition);
  const cameraRef = useRef<Camera>(null);
  
  const [hasPermission, setHasPermission] = useState(false);
  const [isProcessingFace, setIsProcessingFace] = useState(false);
  const [isHelmetDetected, setIsHelmetDetected] = useState(false);
  const [resultMessage, setResultMessage] = useState("");
  const [resultColor, setResultColor] = useState(COLORS.subText);
  // Use SharedValues for worklet-safe timing
  const lastDetectionTimeSV = useSharedValue(0);
  const lastFrameTimeSV = useSharedValue(0);

  // New states for Attendance Choice
  const [awaitingSelection, setAwaitingSelection] = useState(false);
  const [matchedWorker, setMatchedWorker] = useState<{ labourId: string; name: string } | null>(null);

  // Load Helmet Model (TFLite)
  const model = useTensorflowModel(require("../../assets/helmet_model.tflite"));

  // Separate Permission Logic
  useEffect(() => {
    async function checkPermissions() {
      try {
        const currentStatus = Camera.getCameraPermissionStatus();
        if (currentStatus === "granted") {
          setHasPermission(true);
        } else {
          const status = await Camera.requestCameraPermission();
          setHasPermission(status === "granted");
        }
      } catch (err) {
        console.error("Permission Error:", err);
      }
    }
    checkPermissions();
  }, []);

  // Memoized JS function to update state
  const setHelmetState = Worklets.createRunOnJS((detected: boolean, score: number) => {
    // console.log("Helmet Score:", score.toFixed(2));
    if (isHelmetDetected !== detected) {
      setIsHelmetDetected(detected);
    }
  });

  const { resize } = useResizePlugin();

  const frameProcessor = useFrameProcessor((frame) => {
    'worklet'
    const now = Date.now();
    // throttling to ~1.5 FPS to save battery/reduce noise
    if (model.state === "loaded" && !isProcessingFace && (now - lastFrameTimeSV.value) > 650) {
       try {
         lastFrameTimeSV.value = now;
         const resized = resize(frame, {
           scale: { width: 640, height: 640 },
           pixelFormat: 'rgb',
           dataType: 'float32',
         });

         const result = model.model.runSync([resized]);
         if (result && result.length > 0) {
           const output = result[0] as unknown as Float32Array;
           let maxScore = 0;
           const numBoxes = 8400;
           const scoreOffset = 4 * numBoxes; 
           
           for (let i = 0; i < numBoxes; i++) {
             const score = output[scoreOffset + i];
             if (score > maxScore) maxScore = score;
           }

           // Increased threshold to 0.8 to avoid false positives
           const isNowDetected = maxScore > 0.8;
           if (isNowDetected) {
             lastDetectionTimeSV.value = now;
           }
           
           // Hysteresis: Keep "detected" state for a short window to prevent flickering
           const persistentDetection = (now - lastDetectionTimeSV.value) < 1200;
           setHelmetState(persistentDetection, maxScore);
         }
       } catch (e) {
         console.error("Frame Processor Error:", e);
       }
    }
  }, [model, isProcessingFace, setHelmetState]);

  useEffect(() => {
    if (!hasPermission || !device || awaitingSelection || isProcessingFace) return;
    
    let timer: any;

    if (isHelmetDetected) {
      setResultMessage("HELMET OK - KEEP STILL...");
      setResultColor("#22C55E");
      
      // Auto-trigger face recognition after 1.5 seconds of continuous helmet detection
      timer = setTimeout(() => {
        captureAndRecognize(cameraRef);
      }, 1500);
    } else {
      setResultMessage("HELMET REQUIRED TO SCAN");
      setResultColor(COLORS.danger);
    }

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isHelmetDetected, isProcessingFace, awaitingSelection, hasPermission, device]);

  const captureAndRecognize = async (camRef: any) => {
    if (!camRef?.current || isProcessingFace || awaitingSelection) return;
    setIsProcessingFace(true);
    setResultMessage("Identifying Face...");
    setResultColor(COLORS.primary);

    try {
        // Tiny delay to let camera hardware stabilize after pausing frame processor
        await new Promise(resolve => setTimeout(resolve, 150));
        const photo = await camRef.current.takePhoto({ flash: "off" });
        const formData = new FormData();
        formData.append("image", {
            uri: photo.path.startsWith("file://") ? photo.path : `file://${photo.path}`,
            type: "image/jpeg",
            name: "live_face.jpg",
        } as any);

        const baseUrl = getBaseUrl();
        const response = await fetch(`${baseUrl}/api/public/recognize-face`, {
            method: 'POST',
            body: formData,
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({ error: "Server Error" }));
            throw new Error(errorData.error || `Server returned ${response.status}`);
        }

        const data = await response.json();
        console.log("[Verification Result]:", data);

        if (data && data.match) {
            const match = data.match;
            if (match.labourId !== "Unknown") {
                setMatchedWorker({ labourId: match.labourId, name: match.name });
                setAwaitingSelection(true);
                setResultMessage("SELECT ATTENDANCE TYPE");
                setResultColor(COLORS.primary);
            } else {
                setResultColor(COLORS.danger);
                setResultMessage(`ID Failed (Dist: ${match.distance?.toFixed(2)})`);
            }
        } else {
            setResultColor(COLORS.danger);
            setResultMessage(data.error || "Recognition failed.");
        }
    } catch (e: any) {
        console.error("Verification Error:", e);
        setResultColor(COLORS.danger);
        setResultMessage("Error verifying face.");
    } finally {
        setIsProcessingFace(false);
    }
  };

  const handleAttendanceChoice = async (type: 'in' | 'out') => {
    if (!matchedWorker) return;
    try {
      const endpoint = type === 'in' ? '/api/attendance/checkin' : '/api/attendance/checkout';
      const payload = type === 'in' 
        ? {
            labourId: matchedWorker.labourId,
            name: matchedWorker.name,
            date: new Date().toISOString().split("T")[0],
            inTime: new Date().toLocaleTimeString("en-US", { hour12: false }),
          }
        : {
            labourId: matchedWorker.labourId,
            date: new Date().toISOString().split("T")[0],
            outTime: new Date().toLocaleTimeString("en-US", { hour12: false }),
          };

      setResultMessage(type === 'in' ? "Checking In..." : "Checking Out...");
      const baseUrl = getBaseUrl();
      await axios.post(`${baseUrl}${endpoint}`, payload);
      
      setResultColor("#22C55E");
      setResultMessage(type === 'in' ? `Welcome ${matchedWorker.name}! Checked In.` : `Goodbye ${matchedWorker.name}! Salary Calculated.`);

      setTimeout(() => {
          setAwaitingSelection(false);
          setMatchedWorker(null);
          setResultMessage("");
          setIsProcessingFace(false);
      }, 3000);
    } catch (err: any) {
      console.error("Attendance API Error:", err);
      setResultColor(COLORS.danger);
      setResultMessage(err.response?.data?.error || "Transaction Failed");
      setTimeout(() => {
          setAwaitingSelection(false);
          setMatchedWorker(null);
          setIsProcessingFace(false);
      }, 3000);
    }
  };

  if (!hasPermission || !device || model.state !== "loaded") {
    let statusText = "Initializing Entry Gate AI...";
    if (!hasPermission) statusText = "Waiting for Camera Permissions...";
    else if (!device) statusText = `Looking for ${cameraPosition} camera...`;
    else if (model.state === "loading") statusText = "Loading Helmet AI Model...";
    else if (model.state === "error") statusText = "AI Model Error. Please restart.";

    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={{ color: "#fff", textAlign: "center", marginTop: 20 }}>{statusText}</Text>
        {model.state === "error" && (
            <Text style={{ color: COLORS.danger, textAlign: "center", marginTop: 10 }}>
                {model.error?.message || "Unknown Model Error"}
            </Text>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Camera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={true}
        photo={true}
        frameProcessor={frameProcessor}
      />
      
      <View style={styles.header}>
          <Text style={styles.headerTitle}>Live Entry Verification</Text>
          <TouchableOpacity 
            style={styles.flipButton} 
            onPress={() => setCameraPosition(p => p === 'front' ? 'back' : 'front')}
          >
            <Text style={styles.flipButtonText}>Flip Camera</Text>
          </TouchableOpacity>
      </View>

      <View style={styles.overlay}>
         <View style={[
           styles.frameBox, 
           isHelmetDetected ? styles.frameBoxValid : styles.frameBoxInvalid
         ]} />
         
         <View style={styles.badgeContainer}>
            <View style={[styles.badge, { backgroundColor: isHelmetDetected ? "#22C55E" : COLORS.danger }]}>
                <Text style={styles.badgeText}>
                    {isHelmetDetected ? "HELMET DETECTED" : "NO HELMET"}
                </Text>
            </View>
         </View>

         {awaitingSelection && matchedWorker && (
           <View style={styles.selectionOverlay}>
              <Text style={styles.selectionTitle}>Welcome, {matchedWorker.name}</Text>
              <Text style={styles.selectionSub}>Select Attendance Action</Text>
              
              <View style={styles.buttonRow}>
                 <TouchableOpacity 
                   style={[styles.choiceBtn, { backgroundColor: "#22C55E" }]} 
                   onPress={() => handleAttendanceChoice('in')}
                 >
                    <Text style={styles.choiceBtnText}>CHECK IN</Text>
                 </TouchableOpacity>

                 <TouchableOpacity 
                   style={[styles.choiceBtn, { backgroundColor: COLORS.danger }]} 
                   onPress={() => handleAttendanceChoice('out')}
                 >
                    <Text style={styles.choiceBtnText}>CHECK OUT</Text>
                 </TouchableOpacity>
              </View>

              <TouchableOpacity 
                style={styles.cancelLink}
                onPress={() => {
                  setAwaitingSelection(false);
                  setMatchedWorker(null);
                  setIsProcessingFace(false);
                  setResultMessage("");
                }}
              >
                  <Text style={styles.cancelLinkText}>Cancel</Text>
              </TouchableOpacity>
           </View>
         )}
      </View>

      <View style={styles.footer}>
        {resultMessage ? (
             <Text style={[styles.resultMsg, { color: resultColor }]}>{resultMessage}</Text>
        ) : (
             <Text style={[styles.resultMsg, { color: COLORS.subText }]}>
               {isHelmetDetected ? "READY TO SCAN FACE" : "PLEASE WEAR A HELMET"}
             </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000", justifyContent: "center" },
  header: {
      position: "absolute",
      top: 50,
      width: "100%",
      alignItems: "center",
      zIndex: 10,
  },
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "bold", backgroundColor: "rgba(0,0,0,0.6)", padding: 12, borderRadius: 12 },
  flipButton: {
      marginTop: 10,
      backgroundColor: "rgba(255,255,255,0.2)",
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.4)",
  },
  flipButtonText: { color: "#fff", fontWeight: "600" },
  overlay: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: "center",
      alignItems: "center",
  },
  badgeContainer: {
    position: "absolute",
    top: 140,
  },
  badge: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 20,
  },
  badgeText: { color: "#fff", fontWeight: "bold", fontSize: 14 },
  frameBox: {
      width: 280,
      height: 280,
      borderWidth: 4,
      borderRadius: 24,
      backgroundColor: "transparent",
  },
  frameBoxValid: { borderColor: "#22C55E" },
  frameBoxInvalid: { borderColor: COLORS.danger },
  footer: {
      position: "absolute",
      bottom: 0,
      width: "100%",
      backgroundColor: "rgba(0,0,0,0.85)",
      padding: 40,
      borderTopLeftRadius: 32,
      borderTopRightRadius: 32,
      alignItems: "center",
  },
  resultMsg: { fontSize: 18, fontWeight: "800", textAlign: "center" },
  selectionOverlay: {
      position: "absolute",
      backgroundColor: "rgba(0,0,0,0.92)",
      width: "85%",
      padding: 30,
      borderRadius: 32,
      alignItems: "center",
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.1)",
  },
  selectionTitle: { color: "#fff", fontSize: 22, fontWeight: "bold", marginBottom: 4 },
  selectionSub: { color: COLORS.subText, fontSize: 14, marginBottom: 24 },
  buttonRow: { flexDirection: "row", gap: 16 },
  choiceBtn: {
      flex: 1,
      height: 60,
      borderRadius: 16,
      justifyContent: "center",
      alignItems: "center",
  },
  choiceBtnText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
  cancelLink: { marginTop: 24 },
  cancelLinkText: { color: COLORS.subText, textDecorationLine: "underline" },
});
