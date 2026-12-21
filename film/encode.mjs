// node film/encode.mjs : the drawings and the sound become film/out/ox-launch.mp4 and a smaller
// ox-launch-share.mp4 (each drawing is held for two frames)
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const out = join(fileURLToPath(new URL(".", import.meta.url)), "out");
const { status } = spawnSync("ffmpeg", ["-v", "error", "-y", "-framerate", "12", "-pattern_type", "glob", "-i", join(out, "frames", "f*.png"), "-i", join(out, "sound.wav"),
  "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-r", "24", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-af", "loudnorm=I=-14:TP=-1.2:LRA=7", "-ar", "48000", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", "-shortest", join(out, "ox-launch.mp4")], { stdio: "inherit" });
if (status) { console.error("ffmpeg failed"); process.exit(1); }
// The paper grain and dots are most of the size; a light clean-up brings it down without touching the edges.
const share = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", join(out, "ox-launch.mp4"), "-vf", "hqdn3d=2.5:2:3:3", "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-tune", "animation", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", join(out, "ox-launch-share.mp4")], { stdio: "inherit" });
console.log("film/out/ox-launch.mp4, film/out/ox-launch-share.mp4"); process.exit(share.status ?? 1);
