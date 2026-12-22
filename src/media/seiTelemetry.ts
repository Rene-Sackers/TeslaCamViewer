import type { AutopilotState, Gear, TelemetrySample } from '../domain/telemetry.ts';
import type { VideoTrack } from './sampleTable.ts';

/**
 * Tesla stores a small protobuf message in every frame, as a "user data" SEI unit in the video
 * stream. The schema is published at https://github.com/teslamotors/dashcam.
 */

type FrameData = Omit<TelemetrySample, 'time'>;

const USER_DATA_UNREGISTERED = 5;
const MARKER_FILL = 0x42;
const MARKER_END = 0x69;
const STANDARD_GRAVITY = 9.80665;

const GEARS: readonly Gear[] = ['P', 'D', 'R', 'N'];
const AUTOPILOT_STATES: readonly AutopilotState[] = ['off', 'self-driving', 'autosteer', 'cruise'];

const Field = {
  gear: 2,
  speed: 4,
  accelerator: 5,
  steeringAngle: 6,
  blinkerLeft: 7,
  blinkerRight: 8,
  brake: 9,
  autopilot: 10,
  latitude: 11,
  longitude: 12,
  heading: 13,
  accelerationX: 14,
  accelerationY: 15,
} as const;

/** Drops the 0x03 bytes that the video format inserts after two zero bytes. */
export function removeEmulationPrevention(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(bytes.length);
  let length = 0;
  let zeros = 0;
  for (const byte of bytes) {
    if (zeros >= 2 && byte === 3) {
      zeros = 0;
      continue;
    }
    result[length++] = byte;
    zeros = byte === 0 ? zeros + 1 : 0;
  }
  return result.slice(0, length);
}

/** Reads the numeric fields of a protobuf message. Throws a RangeError if it is cut short. */
function readNumericFields(bytes: Uint8Array): Map<number, number> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fields = new Map<number, number>();
  let offset = 0;

  const readVarint = (): number => {
    let value = 0;
    let scale = 1;
    let byte: number;
    do {
      byte = view.getUint8(offset++);
      value += (byte & 0x7f) * scale;
      scale *= 128;
    } while (byte & 0x80);
    return value;
  };

  while (offset < bytes.length) {
    const tag = readVarint();
    const field = Math.floor(tag / 8);
    switch (tag % 8) {
      case 0:
        fields.set(field, readVarint());
        break;
      case 1:
        fields.set(field, view.getFloat64(offset, true));
        offset += 8;
        break;
      case 2:
        offset += readVarint();
        break;
      case 5:
        fields.set(field, view.getFloat32(offset, true));
        offset += 4;
        break;
      default:
        throw new RangeError('Unsupported protobuf wire type');
    }
  }
  return fields;
}

function decodeMessage(bytes: Uint8Array): FrameData | undefined {
  let fields: Map<number, number>;
  try {
    fields = readNumericFields(bytes);
  } catch {
    return undefined;
  }
  // Protobuf omits fields that hold their default value.
  const get = (field: number) => fields.get(field) ?? 0;

  return {
    gear: GEARS[get(Field.gear)] ?? 'P',
    speed: get(Field.speed),
    accelerator: get(Field.accelerator),
    brake: get(Field.brake) !== 0,
    steeringAngle: get(Field.steeringAngle),
    blinkerLeft: get(Field.blinkerLeft) !== 0,
    blinkerRight: get(Field.blinkerRight) !== 0,
    autopilot: AUTOPILOT_STATES[get(Field.autopilot)] ?? 'off',
    latitude: get(Field.latitude),
    longitude: get(Field.longitude),
    heading: get(Field.heading),
    // The sensor's x axis points to the right and its y axis to the back of the car.
    lateralG: get(Field.accelerationX) / STANDARD_GRAVITY,
    longitudinalG: -get(Field.accelerationY) / STANDARD_GRAVITY,
  };
}

/** Decodes the contents of an SEI unit, without its NAL header. */
export function decodeSei(escaped: Uint8Array): FrameData | undefined {
  const bytes = removeEmulationPrevention(escaped);
  let offset = 0;

  const readExtended = (): number => {
    let value = 0;
    while (bytes[offset] === 0xff) {
      value += 0xff;
      offset++;
    }
    return value + (bytes[offset++] ?? 0);
  };

  // The last byte only holds the stop bit.
  while (offset < bytes.length - 1) {
    const type = readExtended();
    const size = readExtended();
    const end = offset + size;
    if (type === USER_DATA_UNREGISTERED) {
      let marker = offset;
      while (bytes[marker] === MARKER_FILL) marker++;
      if (marker > offset && bytes[marker] === MARKER_END) {
        return decodeMessage(bytes.subarray(marker + 1, end));
      }
    }
    offset = end;
  }
  return undefined;
}

function isSei(codec: VideoTrack['codec'], header: number): boolean {
  if (codec === 'h264') return (header & 0x1f) === 6;
  const type = (header >> 1) & 0x3f;
  return type === 39 || type === 40;
}

/** Finds the driving data in the first bytes of a frame. The picture data comes after it. */
export function decodeFrame(
  frame: DataView,
  { codec, nalLengthSize }: Pick<VideoTrack, 'codec' | 'nalLengthSize'>,
): FrameData | undefined {
  const headerSize = codec === 'h264' ? 1 : 2;
  let offset = 0;
  while (offset + nalLengthSize + headerSize < frame.byteLength) {
    let length = 0;
    for (let index = 0; index < nalLengthSize; index++) {
      length = length * 256 + frame.getUint8(offset + index);
    }
    const start = offset + nalLengthSize;
    const end = start + length;
    if (end > frame.byteLength) return undefined;

    if (isSei(codec, frame.getUint8(start))) {
      const contents = new Uint8Array(
        frame.buffer,
        frame.byteOffset + start + headerSize,
        length - headerSize,
      );
      const data = decodeSei(contents);
      if (data) return data;
    }
    offset = end;
  }
  return undefined;
}
