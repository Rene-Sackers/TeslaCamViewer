import type { CameraId } from '../domain/cameras.ts';
import { planDuration, type ExportPiece } from './exportPlan.ts';
import type { ExportJob } from './exportVideo.ts';
import { findEncoderConfig, FrameEncoder, FRAMES_PER_SECOND } from './FrameEncoder.ts';
import { FrameSource } from './FrameSource.ts';
import { arrangeCameras, fitInside, type Layout, type Size } from './layout.ts';

/** Largest sizes to try. Phones often cannot make a video as large as a computer can. */
const SIZE_LIMITS: readonly Size[] = [
  { width: 3840, height: 2160 },
  { width: 2560, height: 1440 },
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
];

async function chooseFormat(job: ExportJob): Promise<[Layout, VideoEncoderConfig]> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') {
    throw new Error('This browser cannot combine or convert videos');
  }
  const cameras = new Set(job.pieces.flatMap(({ parts }) => parts.map((part) => part.camera)));
  const sizes = [...job.tracks.values()];
  const tile = {
    width: Math.max(...sizes.map(({ width }) => width)),
    height: Math.max(...sizes.map(({ height }) => height)),
  };
  for (const limit of SIZE_LIMITS) {
    const layout = arrangeCameras([...cameras], tile, limit);
    const config = await findEncoderConfig(layout);
    if (config) return [layout, config];
  }
  throw new Error('This browser cannot make a video of this size');
}

interface OpenCamera {
  camera: CameraId;
  position: number;
  frames: FrameSource;
}

function openCameras({ parts, duration }: ExportPiece<File>, job: ExportJob): OpenCamera[] {
  return parts.map(({ camera, source, position }) => {
    const track = job.tracks.get(source)!;
    return {
      camera,
      position,
      frames: new FrameSource(source, track, position, position + duration),
    };
  });
}

/** Decodes all cameras, puts them next to each other and encodes the result as a new video. */
export async function combineCameras(job: ExportJob): Promise<void> {
  const [layout, config] = await chooseFormat(job);
  const canvas = new OffscreenCanvas(layout.width, layout.height);
  const context = canvas.getContext('2d', { alpha: false })!;
  const encoder = new FrameEncoder(config, job.writer);
  const total = planDuration(job.pieces);
  let frameIndex = 0;

  try {
    for (const piece of job.pieces) {
      const cameras = openCameras(piece, job);
      try {
        const end = piece.start + piece.duration;
        for (; frameIndex / FRAMES_PER_SECOND < end; frameIndex++) {
          job.signal.throwIfAborted();
          const time = frameIndex / FRAMES_PER_SECOND - piece.start;
          const pictures = await Promise.all(
            cameras.map(({ frames, position }) => frames.frameAt(position + time)),
          );
          // Cameras that did not record during this piece stay black.
          context.fillRect(0, 0, canvas.width, canvas.height);
          for (const [index, picture] of pictures.entries()) {
            if (!picture) continue;
            const { x, y, width, height } = fitInside(layout.tiles.get(cameras[index]!.camera)!, {
              width: picture.displayWidth,
              height: picture.displayHeight,
            });
            context.drawImage(picture, x, y, width, height);
          }
          await encoder.add(canvas);
          job.onProgress(frameIndex / FRAMES_PER_SECOND / total);
        }
      } finally {
        for (const { frames } of cameras) frames.close();
      }
    }
    await encoder.finish();
  } finally {
    encoder.close();
  }
}
