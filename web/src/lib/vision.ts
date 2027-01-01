/** Local face landmark tracking with MediaPipe. Frames are analysed in memory and never stored or sent. */
import { createObserver, headAngles, type Observation } from './observe';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export async function startVision(video: HTMLVideoElement, clock: () => number, onObservation: (o: Observation) => void, onStatus: (s: string) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, frameRate: 15 } });
  video.srcObject = stream;
  await video.play();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  let close = () => {};
  const stop = () => { stopped = true; clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); close(); };
  onStatus('Loading face tracking');
  (async () => {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks(WASM);
    const marker = await FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
    close = () => marker.close();
    if (stopped) return close();
    const observe = createObserver();
    const tick = () => {
      if (stopped) return;
      const r = marker.detectForVideo(video, performance.now());
      const marks = r.faceLandmarks[0];
      const matrix = r.facialTransformationMatrixes[0]?.data;
      const brow = r.faceBlendshapes[0]?.categories.filter((c) => c.categoryName.startsWith('browDown')).reduce((s, c) => s + c.score / 2, 0) ?? 0;
      const angles = matrix ? headAngles(matrix) : { yaw: 0, pitch: 0 };
      observe({ t: clock(), face: !!marks, ...angles, size: marks ? Math.abs(marks[454].x - marks[234].x) : 0, brow }).forEach(onObservation);
      onStatus(marks ? 'Tracking head position' : 'No face in view');
      timer = setTimeout(tick, 180);
    };
    tick();
  })().catch(() => onStatus('Face tracking could not load. The session continues without it.'));
  return stop;
}
