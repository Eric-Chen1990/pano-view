import assert from "node:assert/strict";
import { test } from "node:test";
import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import {
  applyGyroCalibration,
  applyGyroPoseOffset,
  createRelativeCalibration,
  deviceOrientationToQuaternion,
  getScreenOrientationAngle,
  gravityGyroYawOffset,
  gyroFrameShouldContinue,
  gyroPoseAngleDelta,
  gyroSampleShouldWake,
  gyroSensorIntervalSeconds,
  gyroScreenAngleChanged,
  gyroSensorTimestamp,
  posesNearlyEqual,
  quaternionToGyroPose,
  quaternionToGyroPoseEuler,
  reclaimGyroOffsets,
  reduceGyroPitchOffset,
  resolveGyroExitView,
  resolveGyroResetView,
  selectGyroReanchorView,
  shouldReanchorGyro,
  shortestGyroYawDelta,
} from "../src/gyro-orientation";
import {
  GYRO_DISCONTINUITY_ANGLE_DEG,
  GYRO_DISCONTINUITY_SPEED_DEG_PER_S,
  GYRO_POSE_EPSILON,
} from "../src/gyro-types";

function poseFromYawPitchRoll(
  yaw: number,
  pitch: number,
  roll: number,
): Quaternion {
  return new Quaternion().setFromEuler(
    new Euler(
      MathUtils.degToRad(pitch),
      MathUtils.degToRad(-yaw),
      MathUtils.degToRad(roll),
      "YXZ",
    ),
  );
}

test("relative calibration restores the activation yaw and pitch", () => {
  const device = poseFromYawPitchRoll(40, -12, 18);
  const calibration = createRelativeCalibration(
    device,
    -25,
    8,
    new Quaternion(),
  );
  const pose = applyGyroCalibration(
    device,
    calibration,
    new Quaternion(),
  );
  assert.ok(Math.abs(shortestGyroYawDelta(pose.yaw, -25)) < 1e-6);
  assert.ok(Math.abs(pose.pitch - 8) < 1e-6);
});

function mobileSensorPose(screenAngle: number, tilt: number, yaw = 0) {
  // Simulate a phone rotating about the camera's line of sight, then turning
  // around gravity. Keep gamma just inside the device event's angle range.
  const left = tilt >= 0;
  return quaternionToGyroPose(deviceOrientationToQuaternion({
    alpha: ((left ? 90 : 270) - yaw + 360) % 360,
    beta: 90 - Math.abs(tilt),
    gamma: left ? -89.99 : 89.99,
  }, screenAngle, new Quaternion()));
}

for (const { screen, firstTilt, landscapeTilt } of [
  { screen: 0, firstTilt: 0, landscapeTilt: 90 },
  { screen: 90, firstTilt: 0, landscapeTilt: 90 },
  { screen: 90, firstTilt: 45, landscapeTilt: 90 },
  { screen: 90, firstTilt: 90, landscapeTilt: 90 },
  { screen: 270, firstTilt: -45, landscapeTilt: -90 },
]) {
  test(`MobileVR tracks heading with screen angle ${screen}° and opening roll ${firstTilt}°`, () => {
    const activated = mobileSensorPose(screen, firstTilt);
    const offset = { yaw: gravityGyroYawOffset(activated.yaw, 175, false), pitch: 0 };
    const landscape = landscapeTilt > 0 ? 90 : 270;
    const level = applyGyroPoseOffset(mobileSensorPose(landscape, landscapeTilt), offset);
    const turned = applyGyroPoseOffset(mobileSensorPose(landscape, landscapeTilt, 20), offset);
    const tilted = applyGyroPoseOffset(mobileSensorPose(landscape, landscapeTilt * 0.8), offset);
    assert.ok(Math.abs(shortestGyroYawDelta(175, level.yaw)) < 1);
    assert.ok(Math.abs(shortestGyroYawDelta(level.yaw, turned.yaw) - 20) < 1);
    assert.ok(Math.abs(turned.pitch - level.pitch) < 1);
    assert.ok(Math.abs(tilted.roll + landscapeTilt * 0.2) < 1);
  });
}

for (const landscapeAngle of [90, 270]) {
  test(`MobileVR levels the view after opening face down and rotating to ${landscapeAngle}°`, () => {
    const activated = quaternionToGyroPose(deviceOrientationToQuaternion(
      { alpha: 0, beta: 45, gamma: 0 }, 0, new Quaternion(),
    ));
    const offset = { yaw: gravityGyroYawOffset(activated.yaw, 175, false), pitch: 0 };
    const opening = applyGyroPoseOffset(activated, offset);
    const landscapeTilt = landscapeAngle === 90 ? 90 : -90;
    const level = applyGyroPoseOffset(mobileSensorPose(landscapeAngle, landscapeTilt), offset);
    const turned = applyGyroPoseOffset(mobileSensorPose(landscapeAngle, landscapeTilt, 20), offset);
    const tilted = applyGyroPoseOffset(mobileSensorPose(landscapeAngle, landscapeTilt * 0.8), offset);

    assert.ok(Math.abs(shortestGyroYawDelta(175, level.yaw)) < 1);
    assert.ok(Math.abs(opening.pitch + 45) < 1);
    assert.ok(Math.abs(level.pitch) < 1);
    assert.ok(Math.abs(level.roll) < 1);
    assert.ok(Math.abs(shortestGyroYawDelta(level.yaw, turned.yaw) - 20) < 1);
    assert.ok(Math.abs(turned.pitch - level.pitch) < 1);
    assert.ok(Math.abs(tilted.roll + landscapeTilt * 0.2) < 1);
  });
}

test("compass heading and gravity pitch do not depend on the opening view", () => {
  const pose = { yaw: -70, pitch: 33, roll: 12 };
  const offset = { yaw: gravityGyroYawOffset(pose.yaw, 175, true), pitch: 0 };
  assert.deepEqual(applyGyroPoseOffset(pose, offset), pose);
});

test("ordinary gyro exit can level, keep or restore the view", () => {
  const current = { yaw: -170, pitch: -45, fov: 48 };
  const before = { yaw: 175, pitch: 12, fov: 70 };
  assert.deepEqual(resolveGyroExitView("level", current, before), { ...current, pitch: 0 });
  assert.deepEqual(resolveGyroExitView("keep", current, before), current);
  assert.deepEqual(resolveGyroExitView("restore", current, before), before);
});

function ordinaryDevice(screenAngle: number, tilt: number, yaw = 0) {
  const left = screenAngle !== 270;
  return deviceOrientationToQuaternion({
    alpha: ((left ? 90 : 270) - yaw + 360) % 360,
    beta: 90 - Math.abs(tilt),
    gamma: left ? -89.99 : 89.99,
  }, screenAngle, new Quaternion());
}

function replayScreenRotation(nextScreen: number, resetHistory: boolean) {
  const calibration = createRelativeCalibration(
    ordinaryDevice(0, 0),
    0,
    0,
    new Quaternion(),
  );
  const previous = applyGyroCalibration(
    ordinaryDevice(0, 60),
    calibration,
    new Quaternion(),
  );
  const rotated = ordinaryDevice(nextScreen, 61);
  const remapped = applyGyroCalibration(rotated, calibration, new Quaternion());
  const delta = gyroPoseAngleDelta(previous, remapped);
  const reanchor = shouldReanchorGyro(delta, 1 / 60);
  const nextCalibration = !resetHistory && reanchor
    ? createRelativeCalibration(rotated, previous.yaw, previous.pitch, new Quaternion())
    : calibration;
  const levelDevice = ordinaryDevice(nextScreen, 90);
  const turnedDevice = ordinaryDevice(nextScreen, 90, 20);
  return {
    delta,
    reanchor: resetHistory ? false : reanchor,
    level: applyGyroCalibration(levelDevice, nextCalibration, new Quaternion()),
    turned: applyGyroCalibration(turnedDevice, nextCalibration, new Quaternion()),
  };
}

test("ordinary Gyro keeps calibration across a landscape screen change", () => {
  assert.equal(gyroScreenAngleChanged(0, 90), true);
  assert.equal(gyroScreenAngleChanged(90, 90), false);
  for (const screen of [90, 270]) {
    const stale = replayScreenRotation(screen, false);
    const reset = replayScreenRotation(screen, true);
    assert.equal(stale.reanchor, true);
    assert.ok(Math.abs(stale.level.roll) > 20, `stale roll ${stale.level.roll}`);
    assert.ok(Math.abs(stale.turned.pitch) > 5, `stale pitch ${stale.turned.pitch}`);
    assert.equal(reset.reanchor, false);
    assert.ok(Math.abs(reset.level.roll) < 1, `reset roll ${reset.level.roll}`);
    assert.ok(Math.abs(shortestGyroYawDelta(reset.level.yaw, 0)) < 1);
    assert.ok(Math.abs(reset.level.pitch) < 1);
    assert.ok(Math.abs(shortestGyroYawDelta(reset.level.yaw, reset.turned.yaw) - 20) < 1);
    assert.ok(Math.abs(reset.turned.pitch - reset.level.pitch) < 1);
  }
});

test("returning to portrait after landscape keeps the ordinary calibration", () => {
  const calibration = createRelativeCalibration(
    ordinaryDevice(90, 90),
    12,
    -4,
    new Quaternion(),
  );
  const portrait = applyGyroCalibration(
    ordinaryDevice(0, 0),
    calibration,
    new Quaternion(),
  );
  const turned = applyGyroCalibration(
    ordinaryDevice(0, 0, 20),
    calibration,
    new Quaternion(),
  );
  assert.ok(Math.abs(portrait.roll) < 1);
  assert.ok(Math.abs(shortestGyroYawDelta(portrait.yaw, turned.yaw) - 20) < 1);
  assert.ok(Math.abs(turned.pitch - portrait.pitch) < 1);
});

test("a sensor spike after a screen change can still reanchor", () => {
  const settled = { yaw: 4, pitch: -2, roll: 0 };
  const spike = { yaw: 40, pitch: -2, roll: 0 };
  assert.equal(shouldReanchorGyro(gyroPoseAngleDelta(settled, spike), 1 / 60), true);
});

test("screen angles normalize equivalent values and retain the legacy fallback", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const orientation = { angle: 0 };
  const fakeWindow = { screen: { orientation }, orientation: -90 };
  Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWindow });
  try {
    for (const [angle, expected] of [[0, 0], [90, 90], [180, 180], [270, 270], [-90, 270], [360, 0]]) {
      orientation.angle = angle;
      assert.equal(getScreenOrientationAngle(), expected);
    }
    orientation.angle = NaN;
    assert.equal(getScreenOrientationAngle(), 270);
    fakeWindow.orientation = NaN;
    assert.equal(getScreenOrientationAngle(), 0);
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("look-vector pose matches YXZ euler away from the zenith", () => {
  for (const [yaw, pitch, roll] of [
    [0, 0, 0],
    [45, -20, 10],
    [-120, 35, -25],
    [179, -60, 5],
    [-5, 70, 40],
  ] as const) {
    const quaternion = poseFromYawPitchRoll(yaw, pitch, roll);
    const look = quaternionToGyroPose(quaternion);
    const euler = quaternionToGyroPoseEuler(quaternion);
    assert.ok(
      Math.abs(shortestGyroYawDelta(look.yaw, euler.yaw)) < 1e-4,
      `yaw ${yaw}`,
    );
    assert.ok(Math.abs(look.pitch - euler.pitch) < 1e-4, `pitch ${pitch}`);
    assert.ok(Math.abs(look.roll - euler.roll) < 1e-4, `roll ${roll}`);
  }
});

test("near the zenith yaw stays on the previous sample", () => {
  const zenith = poseFromYawPitchRoll(12, 89.5, 30);
  const withHistory = quaternionToGyroPose(zenith, 12);
  assert.ok(Math.abs(shortestGyroYawDelta(withHistory.yaw, 12)) < 1e-9);
  assert.ok(Math.abs(withHistory.pitch - 89.5) < 1e-6);
  const nadir = poseFromYawPitchRoll(-40, -89.5, 0);
  assert.ok(
    Math.abs(shortestGyroYawDelta(quaternionToGyroPose(nadir, -40).yaw, -40)) <
      1e-9,
  );
});

test("full-mode pitch offset shrinks by absolute device pitch change", () => {
  assert.equal(reduceGyroPitchOffset(30, 10), 20);
  assert.equal(reduceGyroPitchOffset(30, -10), 20);
  assert.equal(reduceGyroPitchOffset(-30, 10), -20);
  assert.equal(reduceGyroPitchOffset(-30, -10), -20);
  assert.equal(reduceGyroPitchOffset(5, 10), 0);
  assert.equal(reduceGyroPitchOffset(-5, -10), 0);
  assert.equal(reduceGyroPitchOffset(0, 12), 0);
});

test("clamped views reclaim touch offsets to the visible pose", () => {
  assert.deepEqual(reclaimGyroOffsets(70, 80, 70, 90), {
    yaw: 0,
    pitch: 10,
  });
  assert.ok(
    Math.abs(reclaimGyroOffsets(170, 0, -170, 0).yaw - 20) < 1e-9,
  );
  assert.deepEqual(reclaimGyroOffsets(10, 5, 25, -2), {
    yaw: 15,
    pitch: -7,
  });
});

test("discontinuity reanchor needs both a large jump and high angular speed", () => {
  assert.equal(shouldReanchorGyro(10, 1 / 60), false);
  assert.equal(
    shouldReanchorGyro(GYRO_DISCONTINUITY_ANGLE_DEG, 1 / 60),
    false,
  );
  assert.equal(shouldReanchorGyro(20, 1 / 60), true);
  assert.equal(
    shouldReanchorGyro(20, 20 / (GYRO_DISCONTINUITY_SPEED_DEG_PER_S - 1)),
    false,
  );
  assert.equal(shouldReanchorGyro(20, 0), false);
});

test("MobileVR only re-anchors yaw and pitch discontinuities", () => {
  const level = { yaw: 0, pitch: 0, roll: 0 };
  const rolled = { ...level, roll: 90 };
  assert.equal(shouldReanchorGyro(gyroPoseAngleDelta(level, rolled), 1 / 60), true);
  assert.equal(shouldReanchorGyro(gyroPoseAngleDelta(level, rolled, false), 1 / 60), false);
  assert.equal(shouldReanchorGyro(gyroPoseAngleDelta(level, { ...rolled, yaw: 50 }, false), 1 / 60), true);
});

test("a sensor spike keeps an existing touch offset applied once", () => {
  const sensor = { yaw: 2, pitch: 0, roll: 0 };
  const touch = { yaw: 15, pitch: 0 };
  const anchor = selectGyroReanchorView(sensor);
  const visible = applyGyroPoseOffset({ ...sensor, yaw: anchor.yaw, pitch: anchor.pitch }, touch);
  assert.equal(visible.yaw, 17);
  const doubled = applyGyroPoseOffset(
    { yaw: sensor.yaw + touch.yaw, pitch: sensor.pitch, roll: 0 },
    touch,
  );
  assert.equal(doubled.yaw, 32);
});

test("reset drops the touch offset and lands on the requested view", () => {
  const reset = resolveGyroResetView(10, -3);
  const visible = applyGyroPoseOffset(
    { yaw: reset.yaw, pitch: reset.pitch, roll: 0 },
    { yaw: reset.touchYaw, pitch: reset.touchPitch },
  );
  assert.deepEqual(visible, { yaw: 10, pitch: -3, roll: 0 });
  assert.equal(reset.touchYaw, 0);
  assert.equal(reset.touchPitch, 0);
});

test("discontinuity timing follows the sensor clock instead of the frame clock", () => {
  const sensorInterval = gyroSensorIntervalSeconds(0, 1000 / 60);
  assert.ok(sensorInterval);
  assert.equal(shouldReanchorGyro(16, sensorInterval), false);
  assert.equal(shouldReanchorGyro(16, 1 / 120), true);
  assert.equal(gyroSensorIntervalSeconds(40, 40), null);
  assert.equal(gyroSensorTimestamp(0, 12), 12);
  assert.equal(gyroSensorTimestamp(18, 12), 18);
});

test("settled gyroscope frames do not request another frame", () => {
  const pose = { yaw: 1, pitch: 2, roll: 0 };
  let requests = 0;
  for (let frame = 0; frame < 60; frame += 1) {
    if (gyroFrameShouldContinue(pose, pose, false)) requests += 1;
  }
  assert.equal(requests, 0);
  assert.equal(gyroFrameShouldContinue(pose, { ...pose, yaw: 4 }, false), true);
  assert.equal(gyroFrameShouldContinue(pose, pose, true), true);
});

test("unchanged sensor samples do not wake demand rendering", () => {
  const still = new Quaternion();
  assert.equal(gyroSampleShouldWake(null, still), true);
  assert.equal(gyroSampleShouldWake(still, still.clone()), false);
  const turned = new Quaternion().setFromAxisAngle(
    new Vector3(0, 1, 0),
    MathUtils.degToRad(2),
  );
  assert.equal(gyroSampleShouldWake(still, turned), true);
  const noise = new Quaternion().setFromAxisAngle(
    new Vector3(0, 1, 0),
    MathUtils.degToRad(0.001),
  );
  assert.equal(gyroSampleShouldWake(still, noise), false);
});

test("pose equality uses the shared gyro epsilon", () => {
  const base = { yaw: 0, pitch: 0, roll: 0 };
  assert.equal(
    posesNearlyEqual(base, {
      yaw: GYRO_POSE_EPSILON / 2,
      pitch: 0,
      roll: 0,
    }),
    true,
  );
  assert.equal(
    posesNearlyEqual(base, {
      yaw: GYRO_POSE_EPSILON * 2,
      pitch: 0,
      roll: 0,
    }),
    false,
  );
  assert.ok(gyroPoseAngleDelta(base, { yaw: 20, pitch: 5, roll: -2 }) === 20);
});

test("roll wrapping across ±180° is treated as the same pose", () => {
  assert.equal(
    posesNearlyEqual(
      { yaw: 0, pitch: 0, roll: 181 },
      { yaw: 0, pitch: 0, roll: -179 },
    ),
    true,
  );
  assert.equal(
    posesNearlyEqual(
      { yaw: 0, pitch: 0, roll: -181 },
      { yaw: 0, pitch: 0, roll: 179 },
    ),
    true,
  );
  let roll = 179;
  for (let frame = 0; frame < 120; frame += 1) {
    roll += shortestGyroYawDelta(roll, -179) * 0.5;
  }
  const filtered = { yaw: 0, pitch: 0, roll };
  const target = { yaw: 0, pitch: 0, roll: -179 };
  assert.equal(posesNearlyEqual(filtered, target), true);
  assert.equal(gyroFrameShouldContinue(filtered, target, false), false);
});

test("slow rotation wakes once cumulative motion exceeds the epsilon", () => {
  const pose = (degrees: number) =>
    new Quaternion().setFromAxisAngle(
      new Vector3(0, 1, 0),
      MathUtils.degToRad(degrees),
    );
  let wakeBaseline = pose(0);
  let lastSampleWakes = 0;
  let cumulativeWakes = 0;
  let previousSample = pose(0);
  for (let step = 1; step <= 100; step += 1) {
    const next = pose(step * 0.01);
    if (gyroSampleShouldWake(previousSample, next)) lastSampleWakes += 1;
    previousSample = next;
    if (gyroSampleShouldWake(wakeBaseline, next)) {
      cumulativeWakes += 1;
      wakeBaseline = next;
    }
  }
  assert.equal(lastSampleWakes, 0);
  assert.ok(cumulativeWakes >= 1);
  assert.equal(gyroSampleShouldWake(wakeBaseline, wakeBaseline.clone()), false);
});
