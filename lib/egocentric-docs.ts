/**
 * What one egocentric recording holds, as the sample room states it to a
 * buyer: the cameras, the sensors, and every file with its columns.
 *
 * Read off the files of real recordings, not a vendor's spec. All of the
 * egocentric footage in the catalog comes off the same two-lens headset,
 * which writes the same 14 files for every recording (the seller app's
 * `lib/episode-structures.yaml` refuses an upload missing one). A dataset
 * from another device needs its own version of this before it goes under the
 * same field.
 *
 * There is no head pose or hand pose file, so nothing here says there is.
 */

const EGOCENTRIC_FIELD = "Egocentric video";

export const hasRecordingDocs = (field: string) => field === EGOCENTRIC_FIELD;

export type DocRow = { label: string; text: string };
export type DocSection = { title: string; rows: DocRow[] };

export const RECORDING_DOCS: DocSection[] = [
  {
    title: "Cameras",
    rows: [
      { label: "Layout", text: "Two RGB cameras on the head, left and right, about 64 mm apart" },
      { label: "Resolution", text: "1600 × 1200 per camera" },
      { label: "Frame rate", text: "30 fps" },
      { label: "Sync", text: "Left and right frames end exposure within 0.1 ms of each other" },
      { label: "Video", text: "HEVC in MP4, one file per camera" },
      { label: "Lens", text: "Fisheye" },
      { label: "Frame log", text: "Time, exposure and gain of every frame, for each camera" },
    ],
  },
  {
    title: "IMU",
    rows: [
      { label: "Accelerometer", text: "3 axes, about 800 Hz, m/s², gravity included" },
      { label: "Gyroscope", text: "3 axes, about 800 Hz, rad/s" },
      { label: "Magnetometer", text: "3 axes, 200 Hz" },
    ],
  },
  {
    title: "Audio",
    rows: [{ label: "Sound", text: "2 channels, 16 kHz, 16-bit PCM in MP4" }],
  },
  {
    title: "Calibration",
    rows: [
      { label: "Intrinsics", text: "Per device, for each camera: focal length, optical centre and 8 radial distortion coefficients" },
      { label: "Extrinsics", text: "Per device, for each camera: position in metres and rotation as a quaternion" },
      { label: "Camera to IMU", text: "Time offset for each camera, in seconds" },
      { label: "IMU noise", text: "Noise and bias of the accelerometer and gyroscope" },
    ],
  },
  {
    title: "Time",
    rows: [
      { label: "Clock", text: "Video, sound and sensors share one device clock" },
      { label: "UTC", text: "Every row also has a UTC time. On a recording made before the camera's clock was set, it counts from 1970" },
    ],
  },
];

/** One recording's folder. */
export const RECORDING_TREE = `recording/
├── Camera0/               left camera
│   ├── video.mp4
│   ├── metainfo.csv
│   └── camera_params.json
├── Camera1/               right camera
│   ├── video.mp4
│   ├── metainfo.csv
│   └── camera_params.json
├── Audio/
│   ├── audio.mp4
│   └── metainfo.csv
├── Sensors/
│   ├── accel.csv
│   ├── gyro.csv
│   ├── mag.csv
│   └── imu_calibration.json
├── metainfo.json
└── id.txt`;

export type DocFile = { name: string; holds: string; fields: [name: string, text: string][] };

const SENSOR_TIMES: DocFile["fields"] = [
  ["ts_ns", "Device clock, nanoseconds"],
  ["mono_raw_ns", "Device's raw monotonic clock, nanoseconds"],
];

export const RECORDING_FILES: DocFile[] = [
  {
    name: "Camera0/metainfo.csv, Camera1/metainfo.csv",
    holds: "One row per video frame",
    fields: [
      ["pts_us(exp_end)", "End of exposure on the device clock, microseconds"],
      ["exposure_start_utc_ns", "Start of exposure, UTC nanoseconds"],
      ["exposure_duration_ns", "Exposure, nanoseconds"],
      ["gain", "Sensor gain"],
    ],
  },
  {
    name: "Camera0/camera_params.json, Camera1/camera_params.json",
    holds: "Calibration of that camera",
    fields: [
      ["eye", "left or right"],
      ["width, height", "Pixels"],
      ["intrinsics", "focalX, focalY, centerX, centerY, radialDistortion[8]"],
      ["extrinsics", "position[3], rotation[4]"],
    ],
  },
  {
    name: "Sensors/accel.csv",
    holds: "One row per sample, about 800 Hz",
    fields: [["ts_utc_ns", "UTC nanoseconds"], ["ax, ay, az", "Acceleration, m/s²"], ...SENSOR_TIMES],
  },
  {
    name: "Sensors/gyro.csv",
    holds: "One row per sample, about 800 Hz",
    fields: [["ts_utc_ns", "UTC nanoseconds"], ["gx, gy, gz", "Angular velocity, rad/s"], ...SENSOR_TIMES],
  },
  {
    name: "Sensors/mag.csv",
    holds: "One row per sample, 200 Hz",
    fields: [["ts_utc_ns", "UTC nanoseconds"], ["mx, my, mz", "Magnetic field"], ...SENSOR_TIMES],
  },
  {
    name: "Sensors/imu_calibration.json",
    holds: "Calibration of the IMU",
    fields: [
      ["device_uid", "Same value as id.txt"],
      ["imu.time_alignment_s", "Offset from the IMU to each camera, seconds"],
      ["noise", "Standard deviation of noise and bias, per axis"],
    ],
  },
  {
    name: "Audio/metainfo.csv",
    holds: "One row per block of sound",
    fields: [
      ["pts_us", "Device clock, microseconds"],
      ["ts_utc_ns", "UTC nanoseconds"],
      ["samples", "Samples in the block"],
    ],
  },
  {
    name: "metainfo.json",
    holds: "What the recording is",
    fields: [
      ["sessionId", "The session it belongs to"],
      ["chunkIndex", "Its place in the session, from 0. A long session is cut into recordings of about 30 minutes"],
      ["datasetType", "Video container"],
      ["deviceSn", "Serial number of the headset"],
    ],
  },
];
